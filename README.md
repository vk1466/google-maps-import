# google-maps-import

Bulk import Google Maps saved places from Takeout CSV exports (or URL lists) into a Google Maps Saved list.

Uses Puppeteer with manual sign-in in your installed Chrome browser.

## Setup

```bash
npm install
```

## Usage

```bash
# Single CSV
./import.sh /path/to/places.csv "Want to go"

# Takeout export (all CSVs in Saved/)
./import.sh /path/to/Takeout "Want to go"

# URL text file
./import.sh /path/to/places.txt "Want to go"
```

If Google blocks automated sign-in:

```bash
./connect-chrome.sh                                    # terminal 1
CHROME_DEBUG_URL=http://127.0.0.1:9222 ./import.sh …   # terminal 2
```

Extract URLs without importing:

```bash
python3 extract_urls.py /path/to/Takeout -o places.txt
```
