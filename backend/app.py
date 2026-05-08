import os
import uuid
import io
import logging
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import pandas as pd
from amadeus import Client, ResponseError
import datetime
import yfinance as yf
from dotenv import load_dotenv

from meeting_handler import MeetingHandler

# Load environment variables
load_dotenv(os.path.join(os.path.dirname(__file__), '..', '.env'))

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = Flask(__name__)
CORS(app)  # IMPORTANT for frontend-backend communication

meeting_handler = MeetingHandler()

# Initialize Amadeus client
amadeus = None
client_id = os.getenv("AMADEUS_CLIENT_ID")
client_secret = os.getenv("AMADEUS_CLIENT_SECRET")

if client_id and client_secret:
    try:
        amadeus = Client(
            client_id=client_id,
            client_secret=client_secret
        )
        logger.info("Amadeus API client initialized successfully")
    except Exception as e:
        logger.error(f"Failed to initialize Amadeus client: {e}")
else:
    logger.warning("Amadeus API credentials missing in .env")

# Assuming the frontend is one level up in the "frontend" directory
FRONTEND_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'frontend')

@app.route("/")
def serve_index():
    return send_from_directory(FRONTEND_DIR, "index.html")

@app.route("/api/v1/meetings/join", methods=["POST"])
def join_meeting():
    data = request.json
    url = data.get("url")
    if not url:
        return jsonify({"error": "URL is required"}), 400
    result = meeting_handler.join_meeting(url)
    return jsonify(result)

@app.route("/api/v1/meetings/summarize/<int:meeting_id>", methods=["POST"])
def summarize_meeting(meeting_id):
    result = meeting_handler.generate_summary(meeting_id)
    return jsonify(result)

@app.route("/api/v1/booking/flights/search", methods=["POST"])
def search_flights():
    data = request.json
    origin = data.get("origin", "DEL")
    destination = data.get("destination", "BOM")
    departure_date = data.get("departureDate", "2026-04-20")
    adults = data.get("adults", 1)

    if amadeus:
        try:
            logger.info(f"Fetching live flight data for {origin} -> {destination} on {departure_date}")
            response = amadeus.shopping.flight_offers_search.get(
                originLocationCode=origin,
                destinationLocationCode=destination,
                departureDate=departure_date,
                adults=adults
            )
            return jsonify(response.data)
        except ResponseError as error:
            logger.error(f"Amadeus API error: {error}")
            # Fallback to dummy data on error
    
    logger.info("Using dummy flight data fallback")
    return jsonify([
        {
            "id": "1",
            "itineraries": [{"duration": "PT2H30M", "segments": [{"carrierCode": "6E", "departure": {"at": f"{departure_date}T06:30:00"}, "arrival": {"at": f"{departure_date}T09:00:00"}}]}],
            "price": {"total": "4500", "currency": "INR"},
            "airline": "Indigo"
        },
        {
            "id": "2",
            "itineraries": [{"duration": "PT2H15M", "segments": [{"carrierCode": "AI", "departure": {"at": f"{departure_date}T09:45:00"}, "arrival": {"at": f"{departure_date}T12:00:00"}}]}],
            "price": {"total": "5200", "currency": "INR"},
            "airline": "Air India"
        }
    ])

@app.route("/api/v1/booking/hotels/search", methods=["POST"])
def search_hotels():
    data = request.json
    city_code = data.get("cityCode", "DEL")
    adults = data.get("adults", 1)
    check_in = data.get("checkInDate", "2026-04-20")
    check_out = data.get("checkOutDate", "2026-04-25")

    if amadeus:
        try:
            logger.info(f"Fetching live hotel data for city {city_code}")
            # First find hotels in the city
            hotels_response = amadeus.reference_data.locations.hotels.by_city.get(cityCode=city_code)
            hotel_ids = [hotel['hotelId'] for hotel in hotels_response.data[:10]]
            
            if hotel_ids:
                # Then get offers for those hotels
                offers_response = amadeus.shopping.hotel_offers_search.get(
                    hotelIds=','.join(hotel_ids),
                    adults=adults,
                    checkInDate=check_in,
                    checkOutDate=check_out
                )
                return jsonify(offers_response.data)
        except ResponseError as error:
            logger.error(f"Amadeus API error: {error}")
            # Fallback to dummy data on error

    logger.info("Using dummy hotel data fallback")
    return jsonify([
        {
            "hotel": {"name": "Grand Palace Hotel", "rating": 5, "cityCode": city_code, "address": {"lines": ["Main Street 123"]}},
            "offers": [{"price": {"total": "7500", "currency": "INR"}}],
            "hotelId": "GPH123"
        },
        {
            "hotel": {"name": "City Breez Inn", "rating": 3, "cityCode": city_code, "address": {"lines": ["Side Street 456"]}},
            "offers": [{"price": {"total": "2500", "currency": "INR"}}],
            "hotelId": "CBI456"
        }
    ])

# --- Market Intelligence Endpoints ---
@app.route("/api/v1/market/quote/<symbol>")
def get_market_quote(symbol):
    try:
        ticker = yf.Ticker(symbol)
        info = ticker.info
        
        # Determine current price and prev close with fallbacks
        current_price = info.get('currentPrice') or info.get('regularMarketPrice')
        prev_close = info.get('previousClose') or info.get('regularMarketPreviousClose')
        
        if not current_price:
            # Fallback to history for last price
            hist = ticker.history(period="1d")
            if hist.empty:
                return jsonify({"error": f"Symbol '{symbol}' not found"}), 404
            current_price = hist['Close'].iloc[-1]
            prev_close = ticker.info.get('previousClose') or current_price

        change = current_price - prev_close if prev_close else 0
        change_percent = (change / prev_close * 100) if prev_close else 0
        volume = info.get('volume') or info.get('regularMarketVolume')

        return jsonify({
            "symbol": symbol.upper(),
            "name": info.get('longName') or info.get('shortName') or symbol.upper(),
            "price": round(current_price, 2),
            "change": round(change, 2),
            "change_percent": round(change_percent, 2),
            "volume": volume,
            "currency": info.get('currency', 'USD'),
            "last_updated": datetime.datetime.now().isoformat()
        })
    except Exception as e:
        logger.error(f"Market Quote Error: {e}")
        return jsonify({"error": str(e)}), 500

@app.route("/api/v1/market/history/<symbol>")
def get_market_history(symbol):
    range_param = request.args.get("range", "1D")
    range_map = {
        "1D": {"period": "1d", "interval": "5m"},
        "1W": {"period": "5d", "interval": "30m"},
        "1M": {"period": "1mo", "interval": "1d"},
        "1Y": {"period": "1y", "interval": "1wk"}
    }
    config = range_map.get(range_param, range_map["1D"])

    try:
        ticker = yf.Ticker(symbol)
        hist = ticker.history(period=config["period"], interval=config["interval"])
        
        if hist.empty:
            return jsonify({"error": f"No history found for '{symbol}'"}), 404
        
        hist = hist.reset_index()
        labels = []
        for dt in hist['Datetime' if 'Datetime' in hist.columns else 'Date']:
            if range_param in ["1D", "1W"]:
                labels.append(dt.strftime("%H:%M"))
            else:
                labels.append(dt.strftime("%Y-%m-%d"))
                
        prices = [round(p, 2) for p in hist['Close'].tolist()]
        
        return jsonify({
            "symbol": symbol.upper(),
            "range": range_param,
            "labels": labels,
            "prices": prices
        })
    except Exception as e:
        logger.error(f"Market History Error: {e}")
        return jsonify({"error": str(e)}), 500

# --- Business Reports Endpoints ---
@app.route("/api/v1/reports/upload", methods=["POST"])
def upload_report():
    file_id = str(uuid.uuid4())
    return jsonify({"file_id": file_id, "message": "Report uploaded successfully"})

@app.route("/api/v1/reports/analyze/<file_id>/<analysis_type>")
def analyze_report(file_id, analysis_type):
    content_map = {
        "summary": {
            "title": "Executive Summary",
            "content": "The report indicates strong quarterly growth with a 15% increase in efficiency.",
            "highlights": ["Strong operational performance", "Cost reduction of 12%", "Market share expansion"]
        },
        "metrics": {
            "title": "Key Metrics",
            "metrics": [
                {"label": "Revenue", "value": "$4.2M"},
                {"label": "Growth", "value": "18.5%"},
                {"label": "ROI", "value": "24%"}
            ]
        },
        "alerts": {
            "title": "Alerts & Risks",
            "alerts": ["Potential supply chain bottleneck in Q3", "Increasing competition in Asian markets"]
        },
        "demand": {
            "title": "Demand Insights",
            "insights": ["High interest in cloud offerings", "Growing preference for subscription models"]
        }
    }
    return jsonify(content_map.get(analysis_type, {"title": "Unknown", "content": "No details available."}))

# In-memory storage for datasets
datasets = {}

@app.route("/api/v1/data-intelligence/upload", methods=["POST"])
def upload_data():
    if 'file' not in request.files:
        return jsonify({"error": "No file part"}), 400
    file = request.files['file']
    if file.filename == '':
        return jsonify({"error": "No selected file"}), 400
    
    try:
        df = pd.read_csv(file)
        file_id = str(uuid.uuid4())
        datasets[file_id] = df
        return jsonify({"file_id": file_id, "message": "File uploaded and processed successfully"})
    except Exception as e:
        logger.error(f"Upload processing error: {e}")
        return jsonify({"error": str(e)}), 500

@app.route("/api/v1/data-intelligence/summary/<file_id>", methods=["GET"])
def get_data_summary(file_id):
    df = datasets.get(file_id)
    if df is None:
        return jsonify({"error": "Dataset not found"}), 404
    
    column_info = []
    for col in df.columns:
        info = {
            "name": col,
            "type": str(df[col].dtype),
            "missing": int(df[col].isnull().sum())
        }
        if pd.api.types.is_numeric_dtype(df[col]):
            info.update({
                "mean": float(df[col].mean()) if not df[col].empty else 0,
                "median": float(df[col].median()) if not df[col].empty else 0,
                "std": float(df[col].std()) if not df[col].empty else 0
            })
        column_info.append(info)

    # Generate a more detailed description
    data_type = "Numeric/Statistical" if df.select_dtypes(include='number').shape[1] > df.select_dtypes(exclude='number').shape[1] else "Categorical/Qualitative"
    key_cols = ", ".join(list(df.columns[:5])) + ("..." if len(df.columns) > 5 else "")
    
    description = (
        f"This dataset appears to be primarily **{data_type}** in nature, containing **{df.shape[0]}** rows and **{df.shape[1]}** columns. "
        f"Key attributes identified include **{key_cols}**. "
    )
    
    # Simple insight logic
    if not df.empty:
        numeric_cols = df.select_dtypes(include='number').columns
        if not numeric_cols.empty:
            max_val_col = df[numeric_cols].mean().idxmax()
            description += f"A preliminary scan suggests that **{max_val_col}** shows the highest average distribution within the numeric features. "

    return jsonify({
        "rows": df.shape[0],
        "columns": df.shape[1],
        "description": description,
        "column_info": column_info
    })

@app.route("/api/v1/data-intelligence/clean/<file_id>", methods=["POST"])
def clean_data(file_id):
    df = datasets.get(file_id)
    if df is None:
        return jsonify({"error": "Dataset not found"}), 404
    
    initial_rows = len(df)
    # Basic cleaning
    df_cleaned = df.drop_duplicates()
    dupes_removed = initial_rows - len(df_cleaned)
    # Simple fillna for numeric
    numeric_cols = df_cleaned.select_dtypes(include='number').columns
    missing_before = df_cleaned[numeric_cols].isnull().sum().sum()
    df_cleaned[numeric_cols] = df_cleaned[numeric_cols].fillna(df_cleaned[numeric_cols].median())
    
    datasets[file_id] = df_cleaned
    
    return jsonify({
        "report": {
            "duplicates_removed": int(dupes_removed),
            "missing_values_handled": int(missing_before),
            "final_rows": int(len(df_cleaned))
        },
        "preview": df_cleaned.head(10).to_dict(orient='records')
    })

@app.route("/api/v1/data-intelligence/visualize/<file_id>", methods=["POST"])
def visualize_data(file_id):
    df = datasets.get(file_id)
    if df is None:
        return jsonify({"error": "Dataset not found"}), 404
    
    data = request.json
    chart_type = data.get("chart_type", "bar")
    x_col = data.get("x_col")
    y_col = data.get("y_col")
    
    if x_col not in df.columns:
        return jsonify({"error": f"Column {x_col} not found"}), 400

    # Limit data for visualization performance
    df_viz = df.head(50)

    if chart_type == "pie":
        # For pie, we might want to count occurrences of X if Y is not provided
        if not y_col:
            counts = df_viz[x_col].value_counts().head(10)
            labels = counts.index.tolist()
            values = counts.values.tolist()
            label = f"Distribution of {x_col}"
        else:
            labels = df_viz[x_col].astype(str).tolist()
            values = df_viz[y_col].tolist()
            label = y_col
    elif chart_type == "histogram":
        # Bin numeric data
        if not pd.api.types.is_numeric_dtype(df[x_col]):
             return jsonify({"error": "Histogram requires a numeric X column"}), 400
        counts, bins = pd.np.histogram(df[x_col].dropna(), bins=10)
        labels = [f"{bins[i]:.1f}-{bins[i+1]:.1f}" for i in range(len(counts))]
        values = counts.tolist()
        label = f"Frequency of {x_col}"
    else:
        # Bar, Line, Scatter
        labels = df_viz[x_col].astype(str).tolist()
        if y_col and y_col in df.columns:
            values = df_viz[y_col].tolist()
            label = y_col
        else:
            # Count if Y is not provided
            counts = df_viz[x_col].value_counts()
            labels = counts.index.tolist()
            values = counts.values.tolist()
            label = "Count"

    return jsonify({
        "labels": labels,
        "datasets": [{"label": label, "data": values}],
        "title": f"Analyzing {x_col} {'vs ' + y_col if y_col else ''}",
        "x_label": x_col,
        "y_label": label
    })

@app.route("/analyze", methods=["POST"])
def analyze():
    if 'file' not in request.files:
        return jsonify({"error": "No file"}), 400
    file = request.files["file"]
    try:
        df = pd.read_csv(file)
        return jsonify({
            "rows": df.shape[0],
            "columns": df.shape[1],
            "column_names": list(df.columns)
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route("/<path:path>")
def serve_static(path):
    if os.path.exists(os.path.join(FRONTEND_DIR, path)):
        return send_from_directory(FRONTEND_DIR, path)
    return "Not Found", 404

if __name__ == "__main__":
    app.run(debug=True, port=8000)