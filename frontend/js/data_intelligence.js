let currentFileId = null;
let currentColumns = [];
let myChart = null;

const BASE_URL = "/api/v1/data-intelligence";

async function fetchColumns(file_id) {
    try {
        const response = await fetch(`${BASE_URL}/summary/${file_id}`);
        const data = await response.json();
        if (data.column_info) {
            currentColumns = data.column_info.map(c => c.name);
        }
    } catch (e) {
        console.error("Error fetching columns", e);
    }
}

document.getElementById("uploadForm").addEventListener("submit", async (e) => {
    e.preventDefault();

    const fileInput = document.getElementById("fileInput");
    const uploadStatus = document.getElementById("uploadStatus");
    const featureButtons = document.getElementById("featureButtons");
    const resultCard = document.getElementById("resultCard");

    if (!fileInput.files.length) {
        uploadStatus.innerText = "Please upload a CSV file.";
        return;
    }

    const formData = new FormData();
    formData.append("file", fileInput.files[0]);

    uploadStatus.innerText = "Uploading and initializing...";
    featureButtons.style.display = "none";
    resultCard.style.display = "none";

    try {
        const response = await fetch(`${BASE_URL}/upload`, {
            method: "POST",
            body: formData
        });

        if (!response.ok) {
            const err = await response.json();
            uploadStatus.innerText = `Error: ${err.detail || 'Upload failed'}`;
            return;
        }

        const data = await response.json();
        currentFileId = data.file_id;
        uploadStatus.innerText = "File successfully uploaded. Select an action below.";
        featureButtons.style.display = "flex";

        // Fetch columns in background for visualization
        currentColumns = [];
        fetchColumns(currentFileId);

    } catch (error) {
        uploadStatus.innerText = "Backend connection failed.";
        console.error(error);
    }
});

function showResultCard(title) {
    const card = document.getElementById("resultCard");
    const titleEl = document.getElementById("resultTitle");
    const contentEl = document.getElementById("resultContent");

    card.style.display = "block";
    titleEl.innerText = title;
    contentEl.innerHTML = `
        <div style='display: flex; flex-direction: column; align-items: center; gap: 1rem; padding: 2rem;'>
            <div class="loader-simple"></div>
            <div style='color: var(--text-muted); font-size: 0.9rem;'>Analyzing dataset...</div>
        </div>
    `;

    if (myChart) {
        myChart.destroy();
        myChart = null;
    }

    return contentEl;
}

document.getElementById("btnSummary").addEventListener("click", async () => {
    if (!currentFileId) return;
    const contentEl = showResultCard("AI Summary & Data Insights");

    try {
        const response = await fetch(`${BASE_URL}/summary/${currentFileId}`);
        if (!response.ok) throw new Error("Failed to get summary");

        const data = await response.json();

        let html = '';
        if (data.description) {
            html += `
            <div style="background: rgba(139, 92, 246, 0.05); padding: 1.5rem; border-radius: 12px; border: 1px solid var(--border-accent); margin-bottom: 2rem; box-shadow: 0 4px 20px rgba(0,0,0,0.2);">
                <h4 style="color:var(--accent-primary); margin-bottom: 1rem; display:flex; align-items:center; gap:0.75rem; font-size:1.1rem;">
                    <i class="ph-fill ph-sparkle"></i> AI Data Description
                </h4>
                <p style="color:var(--text-secondary); line-height: 1.8; font-size: 1rem; margin:0; white-space: pre-line;">${data.description}</p>
            </div>
            `;
        }

        html += `
            <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap:1.5rem; margin-bottom: 2rem;">
                <div class="stat-card" style="background: var(--bg-panel); padding: 1.25rem; border-radius: 10px; border: 1px solid var(--border-subtle); text-align:center;">
                    <div style="font-size: 0.75rem; color: var(--text-muted); margin-bottom: 0.5rem; text-transform: uppercase; letter-spacing: 0.05em;">Total Rows</div>
                    <h2 style="color:var(--accent-primary); margin:0;">${data.rows.toLocaleString()}</h2>
                </div>
                <div class="stat-card" style="background: var(--bg-panel); padding: 1.25rem; border-radius: 10px; border: 1px solid var(--border-subtle); text-align:center;">
                    <div style="font-size: 0.75rem; color: var(--text-muted); margin-bottom: 0.5rem; text-transform: uppercase; letter-spacing: 0.05em;">Attributes</div>
                    <h2 style="color:var(--accent-secondary); margin:0;">${data.columns}</h2>
                </div>
            </div>
            
            <div style="overflow-x:auto; border-radius: 8px; border: 1px solid var(--border-subtle);">
                <table class="data-table" style="margin-top:0;">
                    <thead>
                        <tr>
                            <th>Column Attribute</th>
                            <th>Data Type</th>
                            <th>Null Values</th>
                            <th>Mean Avg</th>
                            <th>Median</th>
                        </tr>
                    </thead>
                    <tbody>
            `;

        data.column_info.forEach(col => {
            html += `
                <tr>
                    <td style="font-weight:600; color:var(--text-primary)">${col.name}</td>
                    <td><span style="font-family:monospace; background:rgba(255,255,255,0.05); padding:2px 4px; border-radius:4px;">${col.type}</span></td>
                    <td style="color:${col.missing > 0 ? '#f87171' : 'var(--text-secondary)'}">${col.missing}</td>
                    <td>${col.mean !== undefined ? col.mean.toFixed(2) : '-'}</td>
                    <td>${col.median !== undefined ? col.median.toFixed(2) : '-'}</td>
                </tr>
            `;
        });

        html += `</tbody></table></div>`;
        contentEl.innerHTML = html;

    } catch (e) {
        contentEl.innerHTML = `
            <div style="padding: 2rem; text-align: center; color: #f87171;">
                <i class="ph ph-warning-circle" style="font-size: 3rem; margin-bottom: 1rem;"></i>
                <p>Analysis failed: ${e.message}</p>
            </div>
        `;
    }
});

document.getElementById("btnClean").addEventListener("click", async () => {
    if (!currentFileId) return;
    const contentEl = showResultCard("Automated Data Cleaning");

    try {
        const response = await fetch(`${BASE_URL}/clean/${currentFileId}`, { method: 'POST' });
        if (!response.ok) throw new Error("Failed to clean data");

        const data = await response.json();

        let html = `
            <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:1rem; margin-bottom: 2rem;">
                <div style="background: rgba(6,182,212,0.05); padding: 1.25rem; border-radius: 8px; border: 1px solid rgba(6,182,212,0.2);">
                    <div style="font-size:0.8rem; color:var(--text-muted); margin-bottom:0.25rem;">Duplicates Removed</div>
                    <div style="font-size:1.5rem; font-weight:700; color:var(--accent-primary)">${data.report.duplicates_removed}</div>
                </div>
                <div style="background: rgba(139, 92, 246, 0.05); padding: 1.25rem; border-radius: 8px; border: 1px solid rgba(139, 92, 246, 0.2);">
                    <div style="font-size:0.8rem; color:var(--text-muted); margin-bottom:0.25rem;">Missing Values Fixed</div>
                    <div style="font-size:1.5rem; font-weight:700; color:var(--accent-secondary)">${data.report.missing_values_handled}</div>
                </div>
                <div style="background: var(--bg-panel); padding: 1.25rem; border-radius: 8px; border: 1px solid var(--border-subtle);">
                    <div style="font-size:0.8rem; color:var(--text-muted); margin-bottom:0.25rem;">Final Row Count</div>
                    <div style="font-size:1.5rem; font-weight:700; color:var(--text-primary)">${data.report.final_rows}</div>
                </div>
            </div>
            
            <h4 style="margin-bottom: 1rem; color: var(--text-primary); display:flex; align-items:center; gap:0.5rem;">
                <i class="ph ph-table"></i> Cleaned Dataset Preview (Top 10)
            </h4>
        `;

        if (data.preview && data.preview.length > 0) {
            const cols = Object.keys(data.preview[0]);
            html += `<div style="overflow-x:auto; border-radius: 8px; border: 1px solid var(--border-subtle);"><table class="data-table" style="margin:0;"><thead><tr>`;
            cols.forEach(c => html += `<th>${c}</th>`);
            html += `</tr></thead><tbody>`;

            data.preview.forEach(row => {
                html += `<tr>`;
                cols.forEach(c => html += `<td>${row[c] !== null && row[c] !== undefined ? row[c] : ''}</td>`);
                html += `</tr>`;
            });
            html += `</tbody></table></div>`;
        } else {
            html += `<div style="padding:2rem; text-align:center; color:var(--text-muted);">No preview available</div>`;
        }

        contentEl.innerHTML = html;

    } catch (e) {
        contentEl.innerHTML = `<div style="color:#f87171; padding:2rem;">Error during cleaning: ${e.message}</div>`;
    }
});

document.getElementById("btnVisualize").addEventListener("click", () => {
    if (!currentFileId) return;
    const contentEl = showResultCard("Dynamic Data Visualization");

    let optionsHtml = currentColumns.map(c => `<option value="${c}">${c}</option>`).join('');
    if (!optionsHtml) optionsHtml = `<option value="">(Loading columns...)</option>`;

    let html = `
        <div class="neon-form" style="background: rgba(255,255,255,0.02); padding: 1.5rem; border-radius: 12px; border: 1px solid var(--border-subtle); display:flex; gap:1.25rem; align-items:flex-end; flex-wrap:wrap; margin-bottom: 2.5rem;">
            <div style="flex:1; min-width: 160px;">
                <label style="font-size: 0.75rem; color: var(--text-muted); margin-bottom: 0.5rem; display:block; text-transform: uppercase;">Chart Type</label>
                <select id="vizType" style="width:100%; padding:0.8rem; border-radius:8px; background:var(--bg-panel); color:var(--text-primary); border:1px solid var(--border-subtle); cursor:pointer;">
                    <option value="bar">Bar Chart</option>
                    <option value="line">Line Chart</option>
                    <option value="scatter">Scatter Plot</option>
                    <option value="histogram">Histogram</option>
                    <option value="pie">Pie Chart</option>
                </select>
            </div>
            <div style="flex:1; min-width: 160px;">
                <label style="font-size: 0.75rem; color: var(--text-muted); margin-bottom: 0.5rem; display:block; text-transform: uppercase;">X-Axis (Dimension)</label>
                <select id="vizX" style="width:100%; padding:0.8rem; border-radius:8px; background:var(--bg-panel); color:var(--text-primary); border:1px solid var(--border-subtle); cursor:pointer;">
                    ${optionsHtml}
                </select>
            </div>
            <div style="flex:1; min-width: 160px;" id="vizYContainer">
                <label id="vizYLabel" style="font-size: 0.75rem; color: var(--text-muted); margin-bottom: 0.5rem; display:block; text-transform: uppercase;">Y-Axis (Metric)</label>
                <select id="vizY" style="width:100%; padding:0.8rem; border-radius:8px; background:var(--bg-panel); color:var(--text-primary); border:1px solid var(--border-subtle); cursor:pointer;">
                    <option value="">(Auto Count)</option>
                    ${optionsHtml}
                </select>
            </div>
            <div>
                <button id="btnGenerateViz" class="neon-btn" style="margin-top:0; height: 46px; min-width: 120px;">Update Chart</button>
            </div>
        </div>
        <div id="chartError" style="color:#f87171; margin-bottom:1.5rem; display:none; text-align:center; background:rgba(248,113,113,0.1); padding:0.75rem; border-radius:6px;"></div>
        <div id="chartTitleContainer" style="text-align: center; margin-bottom: 1.5rem; display:none;">
            <h3 id="displayChartTitle" style="color: var(--accent-primary); margin:0;"></h3>
        </div>
        <div style="position: relative; height: 450px; width: 100%; padding: 1rem; background: rgba(0,0,0,0.2); border-radius: 12px;">
            <canvas id="vizCanvas"></canvas>
        </div>
    `;

    contentEl.innerHTML = html;

    const toggleY = () => {
        const type = document.getElementById("vizType").value;
        const yContainer = document.getElementById("vizYContainer");
        const yLabel = document.getElementById("vizYLabel");

        if (type === 'histogram' || type === 'pie') {
            yContainer.style.opacity = '0.5';
            yContainer.style.pointerEvents = 'none';
        } else {
            yContainer.style.opacity = '1';
            yContainer.style.pointerEvents = 'auto';
        }
    };
    document.getElementById("vizType").addEventListener("change", toggleY);
    toggleY();

    if (currentColumns.length === 0) {
        fetchColumns(currentFileId).then(() => {
            const freshOpts = currentColumns.map(c => `<option value="${c}">${c}</option>`).join('');
            document.getElementById("vizX").innerHTML = freshOpts;
            document.getElementById("vizY").innerHTML = `<option value="">(Auto Count)</option>` + freshOpts;
        });
    }

    document.getElementById("btnGenerateViz").addEventListener("click", async () => {
        const chartType = document.getElementById("vizType").value;
        const xCol = document.getElementById("vizX").value;
        const yCol = document.getElementById("vizY").value;
        const errDiv = document.getElementById("chartError");
        errDiv.style.display = "none";

        if (!xCol) {
            errDiv.innerText = "Please select an attribute for the X-axis.";
            errDiv.style.display = "block";
            return;
        }

        const payload = { chart_type: chartType, x_col: xCol, y_col: yCol };

        try {
            const response = await fetch(`${BASE_URL}/visualize/${currentFileId}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });

            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Visualization failed");

            renderChart(chartType, data);

        } catch (e) {
            errDiv.innerText = `Error: ${e.message}`;
            errDiv.style.display = "block";
        }
    });
});

function renderChart(type, data) {
    const ctx = document.getElementById("vizCanvas").getContext("2d");
    const titleContainer = document.getElementById("chartTitleContainer");
    const chartTitle = document.getElementById("displayChartTitle");
    
    if (myChart) myChart.destroy();

    titleContainer.style.display = "block";
    chartTitle.innerText = data.title || "Dataset Visualization";

    const themeColors = [
        'rgba(6, 182, 212, 0.6)',
        'rgba(59, 130, 246, 0.6)',
        'rgba(139, 92, 246, 0.6)',
        'rgba(236, 72, 153, 0.6)',
        'rgba(245, 158, 11, 0.6)'
    ];

    const borderColors = [
        '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899', '#f59e0b'
    ];

    let chartConfig = {
        type: type === 'histogram' ? 'bar' : type,
        data: {
            labels: data.labels || [],
            datasets: data.datasets.map((ds, i) => ({
                label: ds.label,
                data: ds.data,
                backgroundColor: (type === 'pie') ? themeColors : themeColors[i % themeColors.length],
                borderColor: (type === 'pie') ? borderColors : borderColors[i % borderColors.length],
                borderWidth: 2,
                tension: 0.4,
                fill: type === 'line' ? false : true,
                pointBackgroundColor: borderColors[i % borderColors.length],
                pointRadius: 4
            }))
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: type !== 'pie',
                    labels: { color: '#e2e8f0', font: { size: 12 } }
                },
                tooltip: {
                    backgroundColor: 'rgba(15, 23, 42, 0.9)',
                    titleColor: '#06b6d4',
                    padding: 12,
                    cornerRadius: 8
                }
            },
            scales: (type === 'pie') ? {} : {
                x: {
                    title: { display: true, text: data.x_label, color: '#94a3b8', font: { weight: 'bold' } },
                    ticks: { color: '#94a3b8' },
                    grid: { color: 'rgba(255,255,255,0.05)' }
                },
                y: {
                    title: { display: true, text: data.y_label, color: '#94a3b8', font: { weight: 'bold' } },
                    ticks: { color: '#94a3b8' },
                    grid: { color: 'rgba(255,255,255,0.05)' }
                }
            }
        }
    };

    if (type === 'histogram') {
        chartConfig.options.scales.x.categoryPercentage = 1.0;
        chartConfig.options.scales.x.barPercentage = 1.0;
    }

    myChart = new Chart(ctx, chartConfig);
}

document.head.insertAdjacentHTML('beforeend', `
<style>
    .loader-simple {
        width: 48px;
        height: 48px;
        border: 5px solid rgba(139, 92, 246, 0.1);
        border-bottom-color: var(--accent-primary);
        border-radius: 50%;
        display: inline-block;
        box-sizing: border-box;
        animation: rotation 1s linear infinite;
    }
    @keyframes rotation {
        0% { transform: rotate(0deg); }
        100% { transform: rotate(360deg); }
    }
    .stat-card {
        transition: transform 0.2s ease;
    }
    .stat-card:hover {
        transform: translateY(-4px);
    }
</style>
`);


