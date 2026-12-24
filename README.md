# CORS Proxy

Geolonia CORS Proxy. It returns the content of a published Google Sheet with a CORS header, so that a website can read it as CSV.

Only `https://docs.google.com/spreadsheets/...` addresses are allowed as `target`. The allowed origins are in `src/referrers.json`; a client that is not a browser can send any origin, so that list protects nothing.

## Usage

```shell
$ curl "https://9sklrm30w6.execute-api.ap-northeast-1.amazonaws.com/v1/proxy?target=https%3A%2F%2Fdocs.google.com%2Fspreadsheets%2Fd%2Fe%2F2PACX-1vSfOqM3wAcsEmQLDW4nPOaj_WDuhHVETHXaAxaeNepsIOlBdC9aJB_6Kv6aFA_cuVE01Z89l4UpoL2J%2Fpub%3Fgid%3D0%26single%3Dtrue%26output%3Dcsv" --header "Origin: https://geolonia.com" -i
```
