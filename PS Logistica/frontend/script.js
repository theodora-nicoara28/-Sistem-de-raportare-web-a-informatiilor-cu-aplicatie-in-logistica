document.addEventListener('DOMContentLoaded', () => {

    const map = L.map('map').setView([44.57, 26.10], 8);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);

    const OTOPENI_COORDS = { lat: 44.5711, lon: 26.0858 };
    const ETA_RADIUS_KM = 75;
    const ETA_MAX_ALTITUDE_M = 5000;

    const WEATHER_API_KEY = "621f7af191bde132662adce517ee80f4";

    function getDistanceFromLatLonInKm(lat1, lon1, lat2, lon2) {
        const R = 6371; const dLat = deg2rad(lat2 - lat1); const dLon = deg2rad(lon2 - lon1);
        const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)); return R * c;
    }
    function deg2rad(deg) { return deg * (Math.PI / 180); }
    function formatTimeRemaining(timeHours) {
        if (isNaN(timeHours) || timeHours <= 0.01) { return "Aterizare iminentă"; }
        const totalMinutes = Math.round(timeHours * 60); const hours = Math.floor(totalMinutes / 60); const minutes = totalMinutes % 60;
        if (hours > 0) { return `${hours}h ${minutes}m`; } else { return `${minutes}m`; }
    }

    const airplaneIcon = L.icon({
        iconUrl: 'avion.png',
        iconSize: [25, 25], iconAnchor: [12, 12], className: 'airplane-icon'
    });

    let flightMarkers = {};
    const flightListContainer = document.getElementById('flight-list');
    let currentTrackLine = null; 

    const filterContainer = document.getElementById('filter-container');
    let currentFilter = 'all';
    filterContainer.addEventListener('change', (e) => {
        if (e.target.name === 'status-filter') {
            currentFilter = e.target.value;
            applyClientSideFilter();
        }
    });
    function applyClientSideFilter() {
        const items = flightListContainer.getElementsByClassName('flight-report-item');
        for (let item of items) {
            const itemStatus = item.dataset.status;
            item.style.display = (currentFilter === 'all' || itemStatus === currentFilter) ? 'block' : 'none';
        }
    }
    
    async function fetchAndDrawTrack(icaoId) {
        console.log(`Se cere traseul pentru ${icaoId}...`);
        
        if (currentTrackLine) { 
            map.removeLayer(currentTrackLine);
            currentTrackLine = null;
        }

        try {
            const response = await fetch(`http://127.0.0.1:5000/api/track/${icaoId}`);
            if (!response.ok) {
                console.error("Cererea pentru traseu a eșuat");
                return;
            }
            const coordinates = await response.json();
            
            if (coordinates && coordinates.length > 0) {
                currentTrackLine = L.polyline(coordinates, { 
                    color: '#e60000', 
                    weight: 2
                }).addTo(map);
            } else {
                console.log("Nu s-a găsit traseu (track) pentru acest avion.");
            }
        } catch (err) {
            console.error('Eroare la preluarea traseului:', err);
        }
    }

    async function fetchWeather(lat, lon) {
        if (!WEATHER_API_KEY || WEATHER_API_KEY === "CHEIA_DVS_OPENWEATHERMAP_AICI") {
            console.warn("Lipsește cheia API OpenWeatherMap");
            return "N/A (Cheie API lipsă)";
        }
        const weatherUrl = `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&appid=${WEATHER_API_KEY}&units=metric&lang=ro`;
        try {
            const response = await fetch(weatherUrl);
            if (!response.ok) {
                console.error("Eroare API Meteo:", response.status, response.statusText);
                return `Eroare ${response.status}`;
            }
            const data = await response.json();
            const description = data.weather[0]?.description || 'N/A';
            const temp = data.main?.temp !== undefined ? `${Math.round(data.main.temp)}°C` : 'N/A';
            const wind = data.wind?.speed !== undefined ? `${Math.round(data.wind.speed * 3.6)} km/h` : 'N/A';
            return `${description}, ${temp}, Vânt: ${wind}`;
        } catch (error) {
            console.error("Eroare la preluarea datelor meteo:", error);
            return "Eroare rețea meteo";
        }
    }

    async function fetchFlights() {
        const API_ENDPOINT = "http://127.0.0.1:5000/api/flights";
        console.log("Se preiau datele de la backend...");

        try {
            const response = await fetch(API_ENDPOINT);
            if (!response.ok) return;
            const flights = await response.json();
            if (flights.error) return;

            const updatedIds = new Set();
            flightListContainer.innerHTML = '';

            flights.forEach(flight => {
                const id = flight.icao24, lat = flight.latitude, lon = flight.longitude;
                const heading = flight.heading || 0, vertical_rate = flight.vertical_rate;
                const squawk = flight.squawk, velocityMPS = flight.velocity, altitude = flight.altitude;
                const airline_name = flight.airline_name;

                if (id && lat && lon) {
                    const callsign = flight.callsign || 'N/A';
                    const origin = flight.origin_country || 'Necunoscută';
                    const altitudeStr = altitude ? `${altitude} m` : "N/A";
                    const distanceKm = getDistanceFromLatLonInKm(lat, lon, OTOPENI_COORDS.lat, OTOPENI_COORDS.lon);

                    let v_status_icon = '➡️';
                    if (vertical_rate > 0.5) { v_status_icon = '⬆️'; }
                    else if (vertical_rate < -0.5) { v_status_icon = '⬇️'; }

                    let statusText = "Tranzit";
                    let popupEtaString = "";
                    let statusCode = "transit";

                    const isNear = distanceKm < ETA_RADIUS_KM;
                    const isLow = altitude < ETA_MAX_ALTITUDE_M;

                    if (isNear && isLow && v_status_icon === '⬇️') {
                        statusCode = "landing";
                        if (velocityMPS > 10) {
                            const timeHours = distanceKm / (velocityMPS * 3.6);
                            const formattedTime = formatTimeRemaining(timeHours);
                            if (formattedTime === "Aterizare iminentă") {
                                statusText = "<strong>Aterizare iminentă</strong>";
                                popupEtaString = `<b>ETA Otopeni:</b> Aterizare iminentă<br>`;
                            } else {
                                statusText = `Aterizează în <strong>${formattedTime}</strong>`;
                                popupEtaString = `<b>Aterizeaza in:</b> ${formattedTime}<br>`;
                            }
                        } else if (distanceKm < 5) {
                            statusText = "Aproape";
                            popupEtaString = `<b>ETA Otopeni:</b> Aproape<br>`;
                        } else { 
                             statusText = "Aterizare"; 
                             popupEtaString = `<b>Status:</b> Aterizare<br>`;
                        }
                    } else if (isNear && isLow && v_status_icon === '⬆️') {

                        statusCode = "takeoff";
                        statusText = "A decolat";
                        popupEtaString = `<b>Status:</b> A decolat<br>`;
                    }
                  

                    let alert_class = ''; let squawk_info = '';
                    if (squawk === '7700') { alert_class = 'emergency-alert'; squawk_info = '🚨 URGENȚĂ (7700)'; }
                    else if (squawk === '7600') { alert_class = 'emergency-alert'; squawk_info = '📻 RADIO (7600)'; }
                    else if (squawk === '7500') { alert_class = 'emergency-alert'; squawk_info = '⚠️ DETURNARE (7500)'; }

                    const displayName = airline_name ? `${airline_name}` : callsign;

                    const popupContent = `
                        <h4>${displayName} ${v_status_icon}</h4>
                        ${squawk_info ? `<strong>${squawk_info}</strong><br>` : ''}
                        <b>Din:</b> ${origin}<br>
                        <b>Altitudine:</b> ${altitudeStr}<br>
                        ${popupEtaString ? popupEtaString : '<b>Status:</b> Tranzit<br>'}
                        <div id="weather-${id}" style="font-size: 0.9em; color: #555;"><i>Se încarcă meteo...</i></div>
                        <small>ICAO24: ${id} | Squawk: ${squawk || 'N/A'}</small>
                    `;

                    if (flightMarkers[id]) {
                        flightMarkers[id]
                            .setLatLng([lat, lon])
                            .setRotationAngle(heading)
                            .setPopupContent(popupContent);
                    } else {
                        const newMarker = L.marker([lat, lon], {
                            icon: airplaneIcon,
                            rotationAngle: heading,
                            rotationOrigin: 'center center'
                        })
                        .addTo(map)
                        .bindPopup(popupContent);
                        flightMarkers[id] = newMarker;
                    }
                    updatedIds.add(id);

                    let marker = flightMarkers[id]; 

                    marker.off('click'); 
                    marker.on('click', () => {
                        marker.openPopup();     
                        fetchAndDrawTrack(id); 
                     });

                    marker.off('popupopen'); 
                    marker.on('popupopen', async (e) => {
                        const popup = e.popup;
                        const weatherDiv = popup.getElement().querySelector(`#weather-${id}`);
                        if (weatherDiv && weatherDiv.innerHTML.includes('Se încarcă')) {
                           console.log(`Popup deschis pentru ${id}. Se preia meteo...`);
                           const currentLatLng = marker.getLatLng(); 
                           const weatherInfo = await fetchWeather(currentLatLng.lat, currentLatLng.lng);
                           if (weatherDiv) { 
                              weatherDiv.innerHTML = `<b>Meteo:</b> ${weatherInfo}`;
                           }
                        }
                    });

                    const reportItem = document.createElement('div');
                    reportItem.className = `flight-report-item ${alert_class}`;
                    reportItem.dataset.icaoId = id;
                    reportItem.dataset.status = statusCode;

                    reportItem.innerHTML = `
                        <strong>${displayName} </strong> (din ${origin})<br>
                        ${squawk_info ? `<strong>${squawk_info}</strong><br>` : ''}
                        Altitudine: ${altitudeStr} | Status: ${statusText} <br> 
                        <small>ID Avion: ${id} | Squawk: ${squawk || 'N/A'}</small>
                    `;

                    reportItem.addEventListener('click', () => {
                        const clickedId = reportItem.dataset.icaoId;
                        const marker = flightMarkers[clickedId];
                        if (marker) {
                            map.setView(marker.getLatLng(), 10);
                            marker.openPopup();

                            console.log(`Se cere traseul pentru ${clickedId}...`);
                            
                            if (currentTrackLine) {
                                map.removeLayer(currentTrackLine);
                                currentTrackLine = null;
                            }

                            fetch(`http://127.0.0.1:5000/api/track/${clickedId}`)
                                .then(response => response.json())
                                .then(coordinates => {
                                    if (coordinates && coordinates.length > 0) {
                                        currentTrackLine = L.polyline(coordinates, { 
                                            color: '#e60000', 
                                            weight: 2        
                                        }).addTo(map);
                                    } else {
                                        console.log("Nu s-a găsit traseu (track) pentru acest avion.");
                                    }
                                })
                                .catch(err => console.error('Eroare la preluarea traseului:', err));
                            
                        }
                    });
                    
                    flightListContainer.appendChild(reportItem);

                } 
            }); 

            for (const id in flightMarkers) {
                if (!updatedIds.has(id)) {
                    map.removeLayer(flightMarkers[id]);
                    delete flightMarkers[id];
                }
             }
            applyClientSideFilter();

            

        } catch (error) {
            console.error("Eroare la conectarea la backend sau procesare:", error);
        }
    }
    
    fetchFlights();
    setInterval(fetchFlights, 15000);
});


function getDistanceFromLatLonInKm(lat1,lon1,lat2,lon2){const R=6371;const dLat=deg2rad(lat2-lat1);const dLon=deg2rad(lon2-lon1);const a=Math.sin(dLat/2)*Math.sin(dLat/2)+Math.cos(deg2rad(lat1))*Math.cos(deg2rad(lat2))*Math.sin(dLon/2)*Math.sin(dLon/2);const c=2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));return R*c}
function deg2rad(deg){return deg*(Math.PI/180)}
function formatTimeRemaining(timeHours){if(isNaN(timeHours)||timeHours<=0.01){return"Aterizare iminentă"}const totalMinutes=Math.round(timeHours*60);const hours=Math.floor(totalMinutes/60);const minutes=totalMinutes%60;if(hours>0){return`${hours}h ${minutes}m`}else{return`${minutes}m`}}
function applyClientSideFilter(){const items=flightListContainer.getElementsByClassName('flight-report-item');for(let item of items){const itemStatus=item.dataset.status;item.style.display=(currentFilter==='all'||itemStatus===currentFilter)?'block':'none'}}