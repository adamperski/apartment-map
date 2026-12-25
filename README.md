# Westminster, Arvada and Broomfield apartments

An interactive map of apartment complexes in Westminster, Arvada and Broomfield, Colorado, with 2-bedroom rent ranges.

## Add, change or remove an apartment

1. Open the site and click **Edit list**.
2. Add, edit or remove apartments. Changes are only visible in your browser at first.
3. Click **Publish** and follow the three steps to paste the new list into `apartments.json`.

You can also edit `apartments.json` directly on GitHub.

## Show personal markers

Add `#home=latitude,longitude,label` to the end of the site address. Separate several markers with `;`. They appear only for people who open that link and are not stored in this repository.

## Files

- `apartments.json`: the list
- `unlisted.json`: other complexes shown as purple outlines. They disappear from the map once added to the list
- `index.html`, `style.css`, `app.js`: the site
- `vendor/`: Leaflet 1.9.4 (BSD-2-Clause)

Map data and property outlines © OpenStreetMap contributors, available under the Open Database License. Rents are advertised prices from public listing sites and go out of date quickly.
