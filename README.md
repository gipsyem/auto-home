# Auto Home

**Premium Dark automatic Home Assistant dashboard card**  
Version: `0.1.0`

Auto Home discovers your existing Home Assistant Areas and groups their entities
automatically. It uses Home Assistant's Area, Device and Entity registries through
the supported frontend WebSocket API.

## Install from Home Assistant Marketplace

1. Open **Settings → Marketplace**.
2. Search for **Auto Home** (after the repository is published and accepted into the catalog), or add the public GitHub repository as a custom repository.
3. Install Auto Home. Marketplace downloads the card and registers its dashboard resource.
4. Open a dashboard, choose **Edit dashboard → Add card → Manual**, and add:

```yaml
type: custom:auto-home-card
title: Auto Home
```

5. Save. Auto Home will discover Areas and entities automatically.

## Install for development/testing

1. Copy `auto-home.js` to `/config/www/auto-home.js`.
2. Add a dashboard resource:
   - URL: `/local/auto-home.js`
   - Type: JavaScript module
3. Add the manual card YAML above.

## What 0.1.0 does

- Discovers existing Home Assistant Areas.
- Resolves entity area from its direct Area assignment or its device's Area.
- Groups entities by room.
- Shows unassigned entities separately.
- Displays lights, switches, toggles, covers, climate, sensors, binary sensors,
  fans, media players and locks as status tiles.
- Tap-to-toggle lights, switches and input booleans.
- Tap-to-open/close covers.
- Premium dark responsive layout for landscape tablets and desktops.
- Periodically refreshes the registry and responds to live Home Assistant state updates.

## Important behavior

- Auto Home does **not** create or rename Areas. For reliable room grouping, assign
  each device or entity to an Area in Home Assistant first.
- Entities with no Area assignment are shown in **Unassigned**.
- In this first release, climate, lock, fan and media player entities are displayed
  as status tiles; dedicated controls are planned.
- This is a dashboard plugin, not a backend integration. Marketplace installs the
  JavaScript resource; the user adds the one-line card to a dashboard.
- Marketplace publication requires a public GitHub repository and catalog submission.
  A custom repository can be installed before catalog acceptance.

## Development

The card is plain JavaScript and requires no build step.
