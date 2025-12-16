document.addEventListener('DOMContentLoaded', () => {

    const landingTableBody = document.getElementById('landing-table-body');
    const takeoffTableBody = document.getElementById('takeoff-table-body');
    const downloadLandingButton = document.getElementById('download-landing');
    const downloadTakeoffButton = document.getElementById('download-takeoff');

    let landingDataForCSV = [];
    let takeoffDataForCSV = [];

    function convertToCSV(dataArray, headers) {
        let csvContent = headers.join(',') + '\n';

        dataArray.forEach(rowObject => {
            const rowValues = headers.map(headerKey => {
                 let value = rowObject[headerKey] === null || rowObject[headerKey] === undefined ? '' : String(rowObject[headerKey]);
                
                 return `"${value.replace(/"/g, '""')}"`;
            });
            csvContent += rowValues.join(',') + '\n';
        });
        return csvContent;
    }

    function downloadCSV(csvContent, filename) {
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement("a");
        if (link.download !== undefined) {
            const url = URL.createObjectURL(blob);
            link.setAttribute("href", url);
            link.setAttribute("download", filename);
            link.style.visibility = 'hidden';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
        }
    }

    downloadLandingButton.addEventListener('click', () => {
        if (landingDataForCSV.length === 0) {
            alert("Nu există date de aterizare pentru descărcat.");
            return;
        }
        const headers = ['zbor', 'companie', 'tara_origine', 'ora_aterizarii', 'icao24'];
        const csv = convertToCSV(landingDataForCSV, headers);
        
        const dateStr = new Date().toISOString().slice(0, 10);
        downloadCSV(csv, `Rapor_Aterizari_Otopeni_${dateStr}.csv`);
    });

    downloadTakeoffButton.addEventListener('click', () => {
         if (takeoffDataForCSV.length === 0) {
            alert("Nu există date de decolare pentru descărcat.");
            return;
        }
        const headers = ['zbor', 'companie', 'ora_decolarii', 'icao24'];
        const csv = convertToCSV(takeoffDataForCSV, headers);
        
        const dateStr = new Date().toISOString().slice(0, 10);
        downloadCSV(csv, `Raport_Decolari_Otopeni_${dateStr}.csv`);
    });

    async function fetchAndPopulateTables() {
        const landingUrl = "http://127.0.0.1:5000/api/istoric?tip=landed";
        const takeoffUrl = "http://127.0.0.1:5000/api/istoric?tip=departed";
        
        console.log("Se actualizează rapoartele...");

        try {
            const landingResponse = await fetch(landingUrl);
            const rawLandingData = await landingResponse.json(); 

            landingTableBody.innerHTML = '';
            landingDataForCSV = []; 

            if (rawLandingData.length === 0) {
                landingTableBody.innerHTML = `<tr><td colspan="5">Niciun avion aterizat înregistrat azi.</td></tr>`;
            } else {
                rawLandingData.forEach(flight => {
                    const displayName = (flight.airline_name && flight.airline_name !== 'N/A') ? `${flight.airline_name} ${flight.callsign}` : flight.callsign;
                    const eventTime = new Date(flight.timestamp * 1000).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' });
                    
                    landingDataForCSV.push({
                        zbor: displayName,
                        companie: flight.airline_name || 'Necunoscută',
                        tara_origine: flight.origin_country || 'N/A',
                        ora_aterizarii: eventTime,
                        icao24: flight.icao24
                    });

                    const rowHtml = `
                        <tr>
                            <td>${displayName} ⬇️</td>
                            <td>${eventTime}</td>
                            <td style="color:green; font-weight:bold;">Aterizat</td>
                            <td>${flight.icao24}</td>
                        </tr>
                    `;
                    landingTableBody.innerHTML += rowHtml;
                });
            }

            const takeoffResponse = await fetch(takeoffUrl);
            const rawTakeoffData = await takeoffResponse.json();

            takeoffTableBody.innerHTML = '';
            takeoffDataForCSV = []; 

            if (rawTakeoffData.length === 0) {
                takeoffTableBody.innerHTML = `<tr><td colspan="5">Niciun avion decolat înregistrat azi.</td></tr>`;
            } else {
                rawTakeoffData.forEach(flight => {
                    const displayName = (flight.airline_name && flight.airline_name !== 'N/A') ? `${flight.airline_name} ${flight.callsign}` : flight.callsign;
                    const eventTime = new Date(flight.timestamp * 1000).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' });

                    takeoffDataForCSV.push({
                        zbor: displayName,
                        companie: flight.airline_name || 'Necunoscută',
                        ora_decolarii: eventTime,
                        icao24: flight.icao24
                    });

                    const rowHtml = `
                        <tr>
                            <td>${displayName} ⬆️</td>
                            <td>${eventTime}</td>
                            <td style="color:blue; font-weight:bold;">Decolat</td>
                            <td>${flight.icao24}</td>
                        </tr>
                    `;
                    takeoffTableBody.innerHTML += rowHtml;
                });
            }

        } catch (error) {
            console.error("Eroare la preluarea istoricului:", error);
            landingTableBody.innerHTML = `<tr><td colspan="5">Eroare conexiune server.</td></tr>`;
        }
    }

    fetchAndPopulateTables(); 
    setInterval(fetchAndPopulateTables, 30000); 
});