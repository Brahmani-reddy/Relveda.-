# RelVeda

RelVeda is a maps-first dashboard for Indian train locations and running status.

## Start locally

```powershell
npm start
```

Open `http://localhost:4173`.

## Verified train data

The interface starts in clearly-labelled demo telemetry mode. Live data is deliberately fetched only through the server-side `/api/trains` route, never from browser code. To enable a verified feed, use a licensed IRCTC Train Information Enquiry Service (TIES) integration or another authorised provider and set the environment variables in `.env.example` before starting the server.

The upstream response must be JSON in this shape:

```json
{
  "updatedAt": "2026-07-25T10:00:00.000Z",
  "trains": [
    {
      "id": "12951",
      "name": "Mumbai Rajdhani",
      "type": "SF",
      "route": "Mumbai Central → New Delhi",
      "shortRoute": "BCT → NDLS",
      "status": "ontime",
      "statusText": "On time",
      "delay": "On time",
      "time": "15:42",
      "lat": 25.25,
      "lng": 77.86,
      "last": "Kota Jn · 13:56",
      "next": "Mathura Jn · 15:42",
      "progress": 68
    }
  ]
}
```

Allowed status values are `ontime`, `delayed`, and `upcoming`. The server validates and strips all other incoming fields before relaying the response to the browser.

## Security controls

- Secrets remain server-side; the browser never receives an upstream API key.
- The upstream host is explicitly allow-listed and must use HTTPS.
- API responses are size-limited, schema-validated, cached for 15 seconds, and rate-limited.
- Static resources use a restrictive Content Security Policy, MIME sniffing protection, clickjacking protection, a conservative referrer policy, and a restrictive permissions policy.
