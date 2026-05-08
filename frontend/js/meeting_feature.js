document.addEventListener('DOMContentLoaded', () => {
    const joinMeetingBtn = document.getElementById('joinMeetingBtn');
    
    if (joinMeetingBtn) {
        joinMeetingBtn.addEventListener('click', () => {
            const meetingUrl = prompt("Enter the meeting URL (e.g., Zoom, Google Meet Link):");
            
            if (meetingUrl) {
                // Show loading state
                const originalContent = joinMeetingBtn.innerHTML;
                joinMeetingBtn.innerHTML = '<i class="ph-duotone ph-spinner-gap" style="animation:spin 1s infinite"></i> Joining...';
                joinMeetingBtn.disabled = true;

                fetch('/api/v1/meetings/join', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ url: meetingUrl })
                })
                .then(response => response.json())
                .then(data => {
                    if (data.status === 'joined') {
                        alert(`VOXORA:\n\nSuccessfully connected to meeting at:\n${data.url}\n\nAI Assistant is now recording and processing the session.`);
                    } else {
                        alert("Failed to join meeting. Please check the URL and try again.");
                    }
                })
                .catch(error => {
                    console.error('Error joining meeting:', error);
                    alert("A connection error occurred. Please ensure the backend server is running.");
                })
                .finally(() => {
                    joinMeetingBtn.innerHTML = originalContent;
                    joinMeetingBtn.disabled = false;
                });
            }
        });
    }
});
