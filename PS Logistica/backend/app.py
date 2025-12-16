from flask import Flask, jsonify, request
from flask_cors import CORS
import requests
import time
import sqlite3 
from datetime import datetime

app = Flask(__name__)
CORS(app)

DB_NAME = 'istoric_zboruri.db' 

last_known_status = {}

OPENSKY_CLIENT_ID = "theodora03-api-client" 
OPENSKY_CLIENT_SECRET = "5ZDm12vZSSyg7O3yzqJHfLKlCfVBVDdk" 

opensky_token_info = {"token": None, "expires_at": 0}

AIRLINE_CODES = {
    "ROT": "Tarom", "WMT": "Wizz Air Malta", "WZZ": "Wizz Air",
    "RYR": "Ryanair", "THY": "Turkish Airlines", "PGT": "Pegasus Airlines",
    "AUA": "Austrian", "DLH": "Lufthansa", "KLM": "KLM",
    "AFR": "Air France", "BAW": "British Airways", "SXS": "SunExpress",
    "QTR": "Qatar Airways", "UAE": "Emirates", "ETD": "Etihad Airways",
    "LOT": "LOT Polish", "TAP": "TAP Air Portugal", "SWR": "SWISS",
    "ISR": "Israir", "ELY": "EL AL Israel", "BGH": "BH Air", "HYS": "HiSky",  
    "AWG": "GetJet Airlines", "CAI": "Corendon Airlines", 
    "AIC": "Air India",  "FIN": "Finnair", "GAF": "German Air Force",  
    "MYJ": "Maleth-Aero","QAF": "Qatar Amiri Flight","ENT": "Enter Air", "RJA": "Royal Jordanian",   
    "VIR": "Virgin Atlantic", "RJA": "Royal Jordanian","VIR": "Virgin Atlantic",
    "FDB": "FlyDubai", "TOM": "TUI Airways", "TKJ": "Turkish Airlines",  
    "EXS": "Jet2.com", "AWC": "Titan Airways", "WUK": "Wizz Air UK", "FUE": "FlyOne Armenia",
    "UBD": "Air ACT", "DHX": "DHL Air UK",  "CAL": "China Airlines",  "RHH": "Ryanair UK", 
    "FHY": "Freebird Airlines", "GEC": "Lufthansa Cargo", "FOE": "FlyOne", "NJE": "NetJets Europe",   
    "HUN": "Hungarian Air Force", "RRR": "Royal Air Force", "NMA": "Neema Express", "SAZ": "REGA",              
    "PNC": "ASL Airlines Ireland", "BOX": "Aerologic", "ASL": "ASL Airlines Belgium", "ICV": "CargoLogicAir","VJT": "VistaJet" ,
    "MGH": "Mountain Air Cargo" , "LXH": "Luxair Cargo", "LHX": "Lufthansa CityLine", "TVF": "Thai Smile Airways", "SAS": "SAS Scandinavian",    # <-- NOU
    "IBE": "Iberia", "ITY": "ITA Airways",  "AEE": "Aegean Airlines", "EIN": "Aer Lingus", "FIN": "Finnair",
    "BEL": "Brussels Airlines", "EZY": "EasyJet",  "VLG": "Vueling",  "NAX": "Norwegian", "EWG": "Eurowings",           
    "TVS": "Smartwings", "SVA": "Saudia", "SIA": "Singapore Airlines", "KAL": "Korean Air", "JAL": "Japan Airlines",      
    "CPA": "Cathay Pacific", "FDX": "FedEx",  "UPS": "UPS Airlines", "SQC": "Singapore Cargo", "CLX": "Cargolux", "BBC": "Babcock AirAmbulance",
    "THA": "Thai Airways" ,"KRP": "Carpatair", "LZB": "Bulgaria Air Cargo", "YRT": "Air Yorga", "UAL": "United Airlines",
    "ACA": "Air Canada","AZG": "Silk Way West (Cargo)","CFG": "Condor","ABY": "Air Arabia",
    "DEC": "Avion Privat / Light Aircraft", "YRS": "Școala Superioară de Aviație", "S5D": "Avion Privat / Club (Slovenia)","GEL": "Geo Sky",
    "YRMDU": "Scoala Superioara de Aviatie Civila", "NBT": "Norse Atlantic UK", "HVN":"Vietnam Airlines", "EVA":"EVA Air", 
    "YRDCO": "Avion Privat / Light Aircraft", "NBT":"Norse Atlantic Airways", "OMS": "SalamAir", "FIA": "FlyOne", "TCS": "Trans Cargo",
    "DEFBT": "Avion Privat / Light Aircraft", "MEA": "Middle East Airlines"

    
}

def get_airline_from_callsign(callsign):
    """Încearcă să ghicească numele companiei din primele 3 litere ale indicativului."""
    if callsign and len(callsign) >= 3:
        prefix = callsign[:3].upper()
        return AIRLINE_CODES.get(prefix, None) 
    return None

def get_opensky_token():
    
    global opensky_token_info
    current_time = int(time.time())
    if opensky_token_info["token"] and opensky_token_info["expires_at"] > current_time + 60:
        return opensky_token_info["token"]
    print(f"[{time.strftime('%H:%M:%S')}] Se solicită un token NOU de la OpenSky...")
    token_url = "https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token"
    payload = {'grant_type': 'client_credentials','client_id': OPENSKY_CLIENT_ID,'client_secret': OPENSKY_CLIENT_SECRET}
    headers = {'Content-Type': 'application/x-www-form-urlencoded'}
    try:
        resp = requests.post(token_url, headers=headers, data=payload, timeout=10)
        resp.raise_for_status()
        data = resp.json()
        opensky_token_info["token"] = data["access_token"]
        opensky_token_info["expires_at"] = current_time + data["expires_in"]
        print(f"[{time.strftime('%H:%M:%S')}] Token NOU obținut cu succes.")
        return opensky_token_info["token"]
    except requests.exceptions.HTTPError as err:
        print(f"EROARE FATALĂ LA OBȚINEREA TOKEN-ULUI: {err}")
        return None
    except Exception as e:
        print(f"EROARE LA OBȚINEREA TOKEN-ULUI: {e}")
        return None

def init_db():
    conn = sqlite3.connect(DB_NAME)
    cursor = conn.cursor()
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS evenimente (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            icao24 TEXT NOT NULL,
            callsign TEXT,
            airline_name TEXT,
            event_type TEXT NOT NULL, -- 'landing' sau 'takeoff'
            timestamp INTEGER NOT NULL -- Unix timestamp (secunde)
        )
    ''')
    cursor.execute('CREATE INDEX IF NOT EXISTS idx_event_time ON evenimente (timestamp, event_type)')
    conn.commit()
    conn.close()
    print(f"Baza de date '{DB_NAME}' inițializată.")

def log_event(icao24, callsign, airline_name, event_type):
    timestamp = int(time.time())
    conn = sqlite3.connect(DB_NAME)
    cursor = conn.cursor()
    try:
        cursor.execute('''
            INSERT INTO evenimente (icao24, callsign, airline_name, event_type, timestamp)
            VALUES (?, ?, ?, ?, ?)
        ''', (icao24, callsign, airline_name, event_type, timestamp))
        conn.commit()
        print(f"[{time.strftime('%H:%M:%S')}] EVENIMENT SALVAT: {icao24} ({callsign}) - {event_type.upper()}")
    except sqlite3.Error as e:
        print(f"EROARE DB la salvare: {e}")
    finally:
        conn.close()

@app.route('/api/flights')
def get_flights():
    global last_known_status 

    print(f"[{time.strftime('%H:%M:%S')}] Se preiau datele de zbor...")
    access_token = get_opensky_token()
    if not access_token:
        return jsonify({"error": "Autentificare OAuth eșuată."}), 500

    bbox_romania = (43.5, 20.0, 48.3, 30.0)
    flights_url = f"https://opensky-network.org/api/states/all?lamin={bbox_romania[0]}&lomin={bbox_romania[1]}&lamax={bbox_romania[2]}&lomax={bbox_romania[3]}"
    headers = {'Authorization': f'Bearer {access_token}'}

    try:
        resp = requests.get(flights_url, headers=headers, timeout=10)
        resp.raise_for_status()
        data_json = resp.json()

        flights_list = []
        current_visible_icao = set() 
        if data_json.get('states'):
            for state in data_json['states']:
                icao24 = state[0]
                longitude = state[5]
                latitude = state[6]

                if longitude is not None and latitude is not None and not state[8]: 
                    current_visible_icao.add(icao24) 

                    callsign_raw = state[1]
                    callsign = callsign_raw.strip() if callsign_raw else None
                    airline_name = get_airline_from_callsign(callsign)
                    altitude = state[7]
                    vertical_rate = state[11]

                    current_status = 'transit'
                    OTOPENI_COORDS_LAT = 44.5711
                    OTOPENI_COORDS_LON = 26.0858
                    ETA_MAX_ALTITUDE_M = 4000


                    diff_lat = abs(latitude - OTOPENI_COORDS_LAT)
                    diff_lon = abs(longitude - OTOPENI_COORDS_LON)

                    is_near_landing = diff_lat < 0.2 and diff_lon < 0.2 

                   
                    is_near_takeoff = diff_lat < 0.2 and diff_lon < 0.2

                    is_low_landing = altitude is not None and altitude < 4000
                    is_low_takeoff = altitude is not None and altitude < 4000
                    
                    is_descending = vertical_rate is not None and vertical_rate < -0.5
                    is_ascending = vertical_rate is not None and vertical_rate > 0.5

                    if is_near_landing and is_low_landing and is_descending:
                        current_status = 'landing'
                    elif is_near_takeoff and is_low_takeoff and is_ascending:
                        current_status = 'takeoff'

                    previous_status = last_known_status.get(icao24, 'transit') 
                    if current_status != 'transit' and previous_status == 'transit':
                        log_event(icao24, callsign or "N/A", airline_name or "N/A", current_status)
                    
                    last_known_status[icao24] = current_status

                    flight_info = { 
                        "callsign": callsign or "N/A",
                        "origin_country": state[2],
                        "longitude": longitude, "latitude": latitude, "altitude": altitude,
                        "on_ground": state[8], "velocity": state[9], "heading": state[10],
                        "icao24": icao24, "vertical_rate": vertical_rate, "squawk": state[14],
                        "airline_name": airline_name
                    }
                    flights_list.append(flight_info)

        icao_to_remove = set(last_known_status.keys()) - current_visible_icao
        for icao in icao_to_remove:
            del last_known_status[icao]

        print(f"[{time.strftime('%H:%M:%S')}] Găsit {len(flights_list)} zboruri în aer.")
        return jsonify(flights_list)

    except requests.exceptions.HTTPError as err:
        print(f"EROARE HTTP la cererea de zboruri: {err}")
        return jsonify({"error": "Eroare la preluarea datelor de zbor."}), 500
    except requests.exceptions.RequestException as e:
        print(f"EROARE LA CERERE: {e}")
        return jsonify({"error": "Nu s-a putut contacta API-ul OpenSky."}), 500



@app.route('/api/istoric')
def get_istoric():
    ziua_ceruta_str = request.args.get('data', datetime.now().strftime('%Y-%m-%d'))
    tip_eveniment = request.args.get('tip') 

    try:
        dt_start = datetime.strptime(ziua_ceruta_str, '%Y-%m-%d')
        start_of_day_ts = int(dt_start.timestamp())
        end_of_day_ts = start_of_day_ts + (24 * 60 * 60) - 1

        conn = sqlite3.connect(DB_NAME)
        conn.row_factory = sqlite3.Row 
        cursor = conn.cursor()

        query = 'SELECT icao24, callsign, airline_name, event_type, timestamp FROM evenimente WHERE timestamp BETWEEN ? AND ?'
        params = [start_of_day_ts, end_of_day_ts]

        if tip_eveniment == 'departed': 
            tip_eveniment = 'takeoff'
        if tip_eveniment == 'landed': 
            tip_eveniment = 'landing'

        if tip_eveniment in ('landing', 'takeoff'):
            query += ' AND event_type = ?'
            params.append(tip_eveniment)
        
        query += ' ORDER BY timestamp DESC' 

        cursor.execute(query, params)
        evenimente = [dict(row) for row in cursor.fetchall()] 

        conn.close()
        return jsonify(evenimente)

    except ValueError:
        return jsonify({"error": "Format dată invalid. Folosiți YYYY-MM-DD."}), 400
    except sqlite3.Error as e:
        print(f"EROARE DB la citire istoric: {e}")
        return jsonify({"error": "Eroare la interogarea bazei de date."}), 500
    except Exception as e:
        print(f"EROARE Necunoscută la istoric: {e}")
        return jsonify({"error": "Eroare server."}), 500
 
@app.route('/api/track/<icao>')
def get_track(icao):
    print(f"[{time.strftime('%H:%M:%S')}] Se cere traseul pentru: {icao}...")
    
    access_token = get_opensky_token()
    if not access_token:
        return jsonify({"error": "Autentificare OAuth eșuată."}), 500

    track_url = f"https://opensky-network.org/api/tracks/all?icao24={icao}&time=0"
    headers = {'Authorization': f'Bearer {access_token}'}

    try:
        resp = requests.get(track_url, headers=headers, timeout=5)
        resp.raise_for_status()
        data = resp.json()
        waypoints = data.get('path', [])
        coordinates = [[point[1], point[2]] for point in waypoints if point[1] is not None and point[2] is not None]
        
        print(f"[{time.strftime('%H:%M:%S')}] Traseu găsit cu {len(coordinates)} puncte.")
        return jsonify(coordinates)
        
    except requests.exceptions.HTTPError as err:
        print(f"EROARE HTTP la preluarea traseului: {err}")
        return jsonify({"error": "Traseul nu a putut fi preluat (eroare API)"}), 500
    except Exception as e:
        print(f"EROARE la preluarea traseului: {e}")
        return jsonify({"error": "Nu s-a putut prelua traseul"}), 500


if __name__ == '__main__':
    init_db()
    app.run(debug=True, port=5000)