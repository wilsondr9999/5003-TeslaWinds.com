# Tesla Winds and Elevation (TeslaWinds) 2.0

A web app for the browser in a Tesla. It shows how wind and terrain are affecting the car, which helps explain and
plan energy use on a trip. It runs at [teslawinds.com](https://www.teslawinds.com).

## What it does
- **Wind:** direction and speed, split into headwind or tailwind and crosswind relative to the car.
- **Course:** a compass showing the car's course and where the wind comes from.
- **Speed:** ground speed, and air speed (ground speed adjusted for headwind or tailwind).
- **Elevation:** ground elevation, grade, and rate of climb or descent. Grade and rate need about 30 mph (48 km/h).
- **Settings:** imperial or metric units; day, night or automatic display; English, French, Norwegian,
  Spanish, German, Chinese (Simplified), Hindi, Portuguese, Russian or Italian.

The car's position comes from its browser, which asks for permission first. The position is sent to
[Open-Meteo](https://open-meteo.com/) to get wind and elevation; it is not sent to the TeslaWinds server. Wind is a
weather model estimate for the area, not a measurement at the car.

There is nothing to install and no account or API key is needed.

## Which cars it runs on
It should run on any Tesla with a web browser, but it has only been tested on these:

| Car | Tested |
|---|---|
| Model S with MCU1 | The app, parked |
| 2018 Model 3 | The app, parked and driving |
| 2022 Model X | The app, parked and driving |
| 2024 Model S | Browser test page only |
| 2026 Model X | Browser test page only |

The test page (`cartest.html`) checks the features the app needs: browser version, window size, GPS, saved settings
and the connection to the weather service. All five cars passed: the 2018 to 2026 cars with Chrome 155, and the MCU1 car with
its own browser.

Older Model S and X cars with the first touchscreen computer (MCU1) have a much older browser, which the app is
written to support.

## Changes from version 1.x
Version 2 is a complete rewrite.

- **License:** version 1.x had no specified license. Version 2 is licensed under the GNU Affero General Public License,
  version 3.0 or later, and asks each user to agree to it once a year.
- **No API keys:** version 1.x needed each user's own OpenWeatherMap key and GeoNames user name. Version 2 needs neither.
- **Data source:** wind and elevation now both come from Open-Meteo.
- **Screen sizes:** the layout and text resize to fit the browser window, with a separate layout for tall windows. Version 1.x was a fixed 1200 x 640.
- **Speed and course:** uses the car's own speed and heading when they agree with its movement. Version 1.x always
  calculated them from GPS positions.
- **While parked:** shows the car's heading and the wind relative to it, if the car reports a heading.
- **Errors:** says when GPS, wind or elevation data is missing, and removes readings that are too old.
- **Languages:** adds Chinese, Hindi, Portuguese, Russian and Italian.
- **Settings:** remembered by the browser. Bookmarks from version 1.x still work, but any API keys in them are ignored.
- **Removed:** weather station name, position countdown and Google Analytics.
- **Car pictures:** new drawings of a generic modern car, replacing the Model S.
- **Technology:** static files built with TypeScript and Vite, replacing ASP.NET and jQuery.

## Development
- `npm install` once, then `npm run dev` to work on it.
- `npm test` runs the math, weather and settings tests.
- `npm run build` writes the site to `dist/` and fails if any script is newer than ES5.

Add `?demo=1` to the address to simulate a drive near Denver at a desk. It uses live weather data.

### Pages
- `index.html`: the app. Old bookmarks work: `lang`, `units` and `mode` are kept, API keys are dropped.
- `cartest.html`: for owners to open in their cars. Shows browser version, window size, GPS and connection results.

### Old browsers
The oldest target is MCU1. Its browser calls itself WebKit 601 (about Safari 9), but one car tested in December 2026
also supported ES6, async, modules, `fetch` and CSS grid. Other cars may have older software, so the limits stay:
- `public/style.css` uses flexbox only: no CSS grid, custom properties, `min()`, `clamp()` or flex `gap`.
- Do not use `<select>`: the MCU1 browser does not open its list. Settings uses its own list (`openPicker` in `main.ts`).
  Taps are ignored for 0.8 seconds when a list opens or closes, because the next dialog appears under the finger.
- The MCU1 browser window is taller than wide (1160x1372 seen), so the app has a second layout (`.tall`).
- No polyfills are included. Do not use `fetch` or newer built-ins without adding one. The ES5 check catches
  new syntax, but not missing browser features.

### Languages
Labels are in `src/i18n.ts`. Those marked new have not been checked by native speakers; corrections are welcome.
The Chinese font holds only the characters the app uses. After changing Chinese labels, `npm test` says which are
missing. Add them to `scripts/chinese-characters.txt`, then remake both weights (500 and 700) with
[fontTools](https://github.com/fonttools/fonttools) from the full font in the npm package `@fontsource/noto-sans-sc`:

    pyftsubset noto-sans-sc-chinese-simplified-500-normal.woff --text-file=scripts/chinese-characters.txt --flavor=woff --output-file=public/fonts/noto-sans-sc-labels-500-normal.woff

### Report from old browsers
In the MCU1 browser (`QtCarBrowser`), the app requests `report.txt` with a result in the query: `app=started&size=WxH`,
`gps=<result>&by=ask|watch`, `wind=ok|failed-<HTTP status, 0 if unreachable>`. Read the results in the web server's
logs. GPS results are
`ok`, `denied`, `error-2` (no position), `error-3` (timeout) and `silent` (the browser never answered); `none` alone
means it has no location feature. `ask` is one request at a time and `watch` is continuous updates, tried when `ask`
is silent. The report starts only after the user agrees, and the agreement dialog says so. The position is never sent.
Add `?report=1` to the address to try it in any browser. The code is in `src/report.ts`.

### Data
Open-Meteo gives wind, elevation (90 m grid), sunrise and sunset in one call: every 60 seconds while moving,
every 10 minutes while parked, and 5 minutes after a rate-limit reply. It is free for non-commercial use
(no ads or subscriptions), up to 10,000 calls a day, and must be credited.

### Deploying
The app is only static files, so any web server works. The site must be served over HTTPS, or browsers will not give it
the car's location. To support MCU1 cars, allow TLS 1.2 and use an RSA certificate.

teslawinds.com uses Nginx. Copy the contents of `dist/` to the site folder, leaving out `web.config` and `default.aspx`,
which are only for IIS. The main settings, with example names and paths:

```nginx
server {
    listen 443 ssl;
    server_name example.com;
    ssl_certificate     /etc/letsencrypt/live/example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/example.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    root /var/www/teslawinds;
    index index.html;

    # Browsers check for new files on each visit, so cars pick up updates.
    add_header Cache-Control "no-cache";

    gzip on;
    gzip_types text/css application/javascript image/svg+xml;

    # Old bookmarks: keep the settings in the query string.
    location ~* ^/default\.aspx$ {
        return 301 /index.html$is_args$args;
    }

    location / {
        try_files $uri $uri/ =404;
    }
}

# Send HTTP to HTTPS, keeping the full address.
server {
    listen 80;
    server_name example.com;
    return 301 https://$host$request_uri;
}
```

On IIS, copy everything in `dist/`. `web.config` sets the default page and caching, and `default.aspx` redirects old
bookmarks (it needs ASP.NET).

## License
Copyright (C) 2026 Dan Wilson. Licensed under the GNU Affero General Public License, version 3.0 or later: see
[LICENSE](LICENSE). The app shows the same text from `public/license.txt` and links to this repository, from both the
agreement dialog and Settings. If you run a modified version for others, change those links in `index.html` to point to
your own source.

The fonts (Montserrat, Noto Sans Devanagari and Noto Sans SC) are not covered by that license. They have their own,
the SIL Open Font License (see the `LICENSE` files in `public/fonts`).

Data credits: weather data by [Open-Meteo.com](https://open-meteo.com/)
([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)); elevation from the Copernicus DEM GLO-90.

This project is not affiliated with or endorsed by Tesla, Inc.
