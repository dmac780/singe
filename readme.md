# singe.js 🔥

A minimalist hot-reload dev server for HTML, CSS, and JavaScript. 

Save any file and the browser reloads instantly. Built with Node and ws.

## Installation
```bash
npm install github:dmac780/singe
```

## Usage
Create a `public/` folder in your project and add your HTML/CSS/JS files:

```
my-project/
├── node_modules/
├── public/
│   ├── index.html
└── package.json
```

Then run:

```bash
npx singe
```

Your app will be live at `http://localhost:5173`.

### Custom ports

```bash
npx singe 8080        # HTTP on 8080, WebSocket on 8081
npx singe 8080 9000   # HTTP on 8080, WebSocket on 9000
```

## What it does

- Serves files from `public/`
- Watches for changes and reloads the browser
- Shows runtime errors on screen

## What it doesn't do

- No bundling
- No transpiling
- No production builds
- No CSS preprocessing
- No framework magic

This is just for hot-loading HTML, CSS, and JS.

If you need a full build pipeline, use Vite or similar.


## License

MIT