# AnonChat Desktop - Configuration Guide

## Config File Location

The configuration file is automatically created on first launch at:

- **Windows**: `%APPDATA%/AnonChat/config.json`
- **macOS**: `~/Library/Application Support/AnonChat/config.json`
- **Linux**: `~/.config/AnonChat/config.json`

## Configuration Options

```json
{
  "notification": {
    "width": 360,
    "height": 86,
    "gap": 8,
    "margin": 12,
    "duration": 5000,
    "maxCount": 1,
    "backgroundColor": "#1a1a1e",
    "borderRadius": 2
  },
  "app": {
    "trayIcon": null,
    "windowIcon": null
  }
}
```

### Notification Settings

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `width` | number | 360 | Notification popup width in pixels |
| `height` | number | 86 | Notification popup height in pixels |
| `gap` | number | 8 | Gap between stacked notifications |
| `margin` | number | 12 | Margin from screen edge |
| `duration` | number | 5000 | Display duration in milliseconds |
| `maxCount` | number | 1 | Max simultaneous notifications |
| `backgroundColor` | string | `#1a1a1e` | Background color (hex) |
| `borderRadius` | number | 2 | Border radius in pixels |

### App Settings

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `trayIcon` | string/null | null | Path to custom tray icon (PNG, 16x16 or 32x32). Set to null for default. |
| `windowIcon` | string/null | null | Path to custom window icon (PNG, 256x256). Set to null for default. |

## Customizing Images

### Custom Tray Icon

1. Create your icon as a PNG file (recommended: 32x32 pixels)
2. Place it in a persistent location (e.g., `C:\Users\YourName\AnonChat\my-tray.png`)
3. Edit `config.json`:
   ```json
   {
     "app": {
       "trayIcon": "C:\\Users\\YourName\\AnonChat\\my-tray.png"
     }
   }
   ```
4. Restart the app

### Custom Window Icon

1. Create your icon as a PNG file (recommended: 256x256 pixels)
2. Edit `config.json`:
   ```json
   {
     "app": {
       "windowIcon": "C:\\Users\\YourName\\AnonChat\\my-icon.png"
     }
   }
   ```
3. Restart the app

## Notification Styling

The notification uses a rectangular (KakaoTalk-style) design by default. To customize:

```json
{
  "notification": {
    "backgroundColor": "#2d2d3f",
    "borderRadius": 0,
    "width": 400,
    "height": 90
  }
}
```

## Notes

- Changes require an app restart to take effect
- Invalid values fall back to defaults
- The config file is created automatically on first launch
- Deleting `config.json` resets all settings to defaults
