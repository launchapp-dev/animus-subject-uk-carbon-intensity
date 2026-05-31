# animus-subject-uk-carbon-intensity

UK Carbon Intensity subject backend for Animus.

## Install

```bash
animus plugin install launchapp-dev/animus-subject-uk-carbon-intensity --require-signature
```

## Configuration

Optional environment:

- `UK_CARBON_INTENSITY_API_URL` defaults to `https://api.carbonintensity.org.uk/intensity`.
- `UK_CARBON_INTENSITY_FROM` sets an optional start datetime for historical or forecast intervals.
- `UK_CARBON_INTENSITY_TO` sets an optional end datetime for interval queries. It is used only with `UK_CARBON_INTENSITY_FROM`.
- `UK_CARBON_INTENSITY_QUERY` applies a local text query over timestamps, forecast, actual, and index.
- `UK_CARBON_INTENSITY_INDEX` filters locally by intensity index, such as `low`, `moderate`, `high`, or `very high`.
- `UK_CARBON_INTENSITY_LIMIT` caps each list page between 1 and 500 records. Defaults to `100`.

## Subject Kind

This plugin serves `uk.carbon.intensity` subjects. Subject ids are shaped as:

```text
uk.carbon.intensity:2026-05-31T03%3A00%3A00.000Z:2026-05-31T03%3A30%3A00.000Z:<encoded-interval-payload>
```

The plugin maps Great Britain carbon intensity intervals to Animus subjects.
Interval start/end, forecast gCO2/kWh, actual gCO2/kWh, intensity index, and raw
decoded metadata are preserved in `custom`.

## Source

The default source is the official Carbon Intensity API for Great Britain:

- `https://api.carbonintensity.org.uk/`
- `https://carbon-intensity.github.io/api-definitions/`
- `https://api.carbonintensity.org.uk/intensity`
