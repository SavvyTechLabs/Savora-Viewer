# Savora Viewer

A powerful web-based 3D viewer for BIM models with integrated IDS (Information Delivery Specification) validation, BCF and quantity take-off. Built with React, Vite, Three.js, and That Open Engine libraries, it runs fully in the browser and is optimized for hosting on GitHub Pages.

**All data is processed locally in the user's browser (PC, phone, tablet, etc.). No model data leaves the user's device.** 

## Savora 2.0 (major update)

Savora 2.0 is rebuilt on the latest That Open Engine (`@thatopen/components` 3.6, `components-front` 3.6, `fragments` 3.6, `ui` / `ui-obc` 3.4, `web-ifc` 0.0.81, `three` 0.187). We reuse That Open's ready-made components and UI wherever they exist and keep our own code to the Savora-specific tools.

**What changed**

- **That Open UI everywhere:** the app shell is a `bim-grid` with a tabbed sidebar, a floating `bim-toolbar` and the `bim-view-cube`. Menus, panels, tables and forms are the standard `@thatopen/ui` components, themed with Savora colours.
- **Sub-apps:** the 7,500-line `App.tsx` is gone. Each feature lives in `src/apps/<name>`.
- **IDS Checker on That Open `IDSSpecifications`:** our own validator, workers and caches are replaced by the engine's validator and the ui-obc IDS chart.
- **New features from That Open:** BCF topics (create, comment, viewpoints, import/export `.bcf`), 2D plan and elevation views, saved viewpoints, area / volume / angle measurement, first-person and plan navigation, X-ray (ghost) mode, render styles from the new deferred postproduction pipeline, classifications (category / storey / model) with isolate & hide.
- **Technical drawings (Drawings tab):** floor plans and elevations projected from the model (TechnicalDrawings + EdgeProjector), dimensions, angles, slopes, leaders, callouts and symbols (DrawingEditor), A1/A3 sheets with a Savora title block (bim-sheet-board) and DXF export. Edge projection uses WebGPU, so it needs a browser with WebGPU (current Chrome, Edge, Safari).
- **Sections and display:** section fills and outlines on every clipping plane and 2D view (ClipStyler), selection outline (Outliner), note pins (Marker, placed with FastModelPicker), sun shadows (ShadowedScene) and measurement snap settings, all in the toolbar's Display menu.
- **Search tab:** saved queries by IFC class and attribute (ItemsFinder) with isolate/select, import/export as JSON, a category pie chart and an attribute distribution chart (ui-obc charts). The Properties tab shows the selection's bounding box (BoundingBoxer).
- **Data tab:** point clouds (PointCloudLoader, Potree 2.0), Gaussian splats (SplatLoader, `.ply`), IFC road/rail alignments with stations and cross sections (CivilNavigators), and the IFC splitter: split an IFC file into parts or export the selection as a new IFC, all in the browser.
- **Modern Savora look:** colours from the logo (orange network brain, navy wordmark) on That Open design tokens, Plus Jakarta Sans, an icon rail for the sub-apps, floating rounded cards, a frosted-glass toolbar and matching light and dark modes. Icons are bundled with the app (`npm run icons` regenerates `src/shell/icons.json`), so nothing is fetched from the Iconify API.
- **Kept and wired to the new engine:** Parametric Filter, QTO with Excel cost database and IDS Creator (with "validate" straight into the checker).
- **AI Chat removed:** AI will come back later as an MCP server; 2.0 has no AI provider or stored API key.
- **Robustness:** the fragments worker and web-ifc wasm are now bundled with the app and always match the installed versions (no runtime download from thatopen.github.io / unpkg).

**Project structure**

```
src/
  main.ts                 boot + bim-grid layout
  core/                   engine setup, ViewerApi adapter, item data helpers, app bus
  shell/                  header, theme, progress overlay
  apps/
    models/               load IFC/FRAG, models list, spatial tree, classifications
    properties/           itemsData table, search, TSV/CSV export
    viewport/             toolbar: camera, visibility, clipping, measurements, display
    ids/                  IDS Checker (That Open) + IDS Creator (React)
    bcf/                  BCF topics (That Open)
    views/                2D views + viewpoints (That Open)
    drawings/             technical drawings, annotations, sheets, DXF (That Open)
    search/               saved queries + charts (That Open)
    data/                 point clouds, splats, civil alignments, IFC splitter (That Open)
    filter/ qto/          Savora React tools
    legacy/ReactApps.tsx  mounts the React tools above the That Open layout
```

## Usage Guide

### Loading Models
1. Click **Model Explorer** button in the top toolbar (or the floating circular icon in the lower-right)
2. In the Model Explorer panel, click **Open IFC / FRAG**
3. Select one or more `.ifc` or `.frag` files from your computer
4. The model(s) will load and display in the 3D viewer
5. Use **Fit to Model** to center the view on your loaded models

### Exploring Properties
1. Click any element in the 3D viewer to select it
2. The **Selection Properties** panel shows all property sets for that element
3. Switch between **Favorites** and **All Properties** tabs
4. Click the ⭐ icon next to any property to add it to favorites
5. Use the search box to filter properties by name or value
6. Click **Export** to save properties as CSV (selection or entire model)
7. Click the copy icon to copy raw element JSON to clipboard

### IDS Validation Workflow
1. Click the **IDS Checker** floating button (circular icon with checkmark)
2. Click **Load IDS XML** and select your `.ids` validation file
3. Click **Run Check** to validate the loaded model against IDS rules
4. View the **Summary** tab for pass/fail statistics by rule
5. Switch to **Details** tab to see individual element validation results
6. Use filters to narrow results by rule, status (pass/fail), or search term
7. Click the highlight icon next to any rule to visualize results in 3D (green = pass, red = fail)
8. Click any detail row to isolate and focus the camera on that element
9. Export results to CSV or JSON for reporting

### IDS Creation Workflow
1. Click the **IDS Creator** floating button (circular icon with pencil)
2. Click **Add Specification** to create a new validation rule
3. **Capture Applicability** (which elements to check):
   - Select an element in the 3D viewer
   - Click **Use current selection** under "Applicability"
   - The element's IFC class and properties are captured
4. **Capture Requirements** (what must be true):
   - Select the same or different element
   - Click **Use current selection** under "Requirements"
   - Click the edit icon to choose specific properties and set validation rules
   - In the property picker, select a property set and property name
   - Choose an operator (equals, contains, matches, etc.) and enter expected value
   - Click **Save Rule**
5. Repeat for multiple specifications as needed
6. Set the filename in the header text field (without `.ids` extension)
7. Click the **Validate** (play) button to test immediately in IDS Checker
8. Click **Save** to download the `.ids` XML file
9. Click **Load** to import and edit existing IDS files

### Tips & Shortcuts
- **Mouse Navigation**:
  - Left click + drag: Rotate view
  - Right click + drag: Pan view
  - Scroll wheel: Zoom in/out
  - Scroll wheel cklick: Pan view
  - Click element: Select and view properties

- **Panel Management**:
  - All panels are draggable by their header bar
  - Most panels are resizable by dragging the resize handle (bottom-right corner)
  - Click minimize icon to collapse panels while keeping them open
  - Close panels completely to show floating toolbar icons

- **Performance**:
  - For large models, consider using `.frag` format (pre-processed)
  - IFC conversion happens in browser and may take time for large files
  - Web Workers handle validation in background without blocking UI

- **IDS Best Practices**:
  - Start with simple specifications and test frequently
  - Use the direct validation button (▶) to test without saving
  - Filter validation results to focus on specific issues
  - Export validation results for sharing with team members

```powershell
npm run deploy
```

## Known Issues & Limitations
- **Memory Usage**: Multiple large models loaded simultaneously may cause memory issues in some browsers.
- **Unicode Characters**: Some property names with special characters (en-dash vs hyphen) are normalized for validation accuracy.
- **Browser Compatibility**: Best experience on Chrome/Edge. Firefox and Safari are supported but may have minor rendering differences.

## Troubleshooting
 
- **Properties not showing**:
  - Some IFC files may have incomplete or non-standard property structures.
  - Try clicking different elements to ensure proper selection.

### IDS Validation Issues
- **Validation not running**:
  - Ensure model is loaded before running IDS check.
  - Check that IDS XML file is valid and follows buildingSMART IDS specification.
  
- **Elements not highlighting**:
  - Some older `.frag` files may not support highlighting.

### Key Technologies
- **React 18** with TypeScript for UI components
- **Vite** for fast development and optimized production builds
- **Three.js** for 3D rendering
- **@thatopen/components** and **@thatopen/fragments** for BIM model handling
- **Material-UI (MUI)** for professional UI components
- **Zustand** for lightweight state management
- **IndexedDB** for client-side IDS data persistence
- **Web Workers** for non-blocking validation and property extraction

## Roadmap

Planned features and improvements:

- [ ] **QTO**: Extract QTO from the model and add cost and labor hours.
- [ ] **MCP**: Use MCP server to feed LLM with information in a more efficient way then trad.

## Contributing

Contributions are welcome! If you'd like to contribute:

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

### Development Guidelines
- Follow TypeScript best practices and existing code style
- Add tooltips to new interactive elements
- Test with both IFC and FRAG files before submitting
- Update README.md if adding new features
- Ensure `npm run build` completes without errors

## Acknowledgments

Built with excellent open-source tools:
- [That Open Company](https://thatopen.com/) - `@thatopen/components` and `@thatopen/fragments`
- [Three.js](https://threejs.org/) - 3D rendering library
- [Material-UI](https://mui.com/) - React component library
- [buildingSMART](https://www.buildingsmart.org/) - IDS specification and validation
- [Web-IFC](https://github.com/ThatOpen/engine_web-ifc) - Browser-based IFC parsing

## License
This project is open source. See `LICENSE` for details.
---

**Made with ❤️ for the BIM community**
