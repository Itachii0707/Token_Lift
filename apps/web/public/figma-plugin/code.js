figma.showUI(__html__, { width: 440, height: 540 });

function hexToRgb(hex) {
  const clean = (hex || '#000000').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 0, g: 0, b: 0 };
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

function parseCssDropShadow(cssShadow) {
  const m = String(cssShadow || '').match(
    /(-?\d+(?:\.\d+)?)px\s+(-?\d+(?:\.\d+)?)px\s+(\d+(?:\.\d+)?)px(?:\s+(-?\d+(?:\.\d+)?)px)?\s+(rgba?\([^)]+\)|#[0-9a-fA-F]{3,8})/i
  );
  if (!m) {
    return {
      type: 'DROP_SHADOW',
      color: { r: 0, g: 0, b: 0, a: 0.08 },
      offset: { x: 0, y: 4 },
      radius: 12,
      spread: 0,
      visible: true,
      blendMode: 'NORMAL',
    };
  }
  const x = parseFloat(m[1]) || 0;
  const y = parseFloat(m[2]) || 2;
  const radius = Math.max(0, parseFloat(m[3]) || 8);
  const spread = parseFloat(m[4]) || 0;
  let color = { r: 0, g: 0, b: 0, a: 0.08 };
  const rawColor = m[5];
  if (rawColor.startsWith('#')) {
    const rgb = hexToRgb(rawColor);
    color = { r: rgb.r, g: rgb.g, b: rgb.b, a: 0.16 };
  } else {
    const rgba = rawColor.match(/([\d.]+)/g);
    if (rgba && rgba.length >= 3) {
      color = {
        r: Math.min(1, (parseFloat(rgba[0]) || 0) / 255),
        g: Math.min(1, (parseFloat(rgba[1]) || 0) / 255),
        b: Math.min(1, (parseFloat(rgba[2]) || 0) / 255),
        a: rgba[3] !== undefined ? Math.min(1, Math.max(0.02, parseFloat(rgba[3]))) : 0.14,
      };
    }
  }
  return {
    type: 'DROP_SHADOW',
    color,
    offset: { x, y },
    radius,
    spread,
    visible: true,
    blendMode: 'NORMAL',
  };
}

async function resolveSafeFont(family, weight) {
  const style = (weight || 400) >= 600 ? 'Bold' : 'Regular';
  const cleanFamily = (family || 'Inter').split(',')[0].replace(/^["']|["']$/g, '').trim();
  if (cleanFamily && cleanFamily !== 'Inter') {
    try {
      await figma.loadFontAsync({ family: cleanFamily, style });
      return { family: cleanFamily, style };
    } catch {
      // Fall back to Inter when the extracted OS/webfont isn't installed locally
    }
  }
  await figma.loadFontAsync({ family: 'Inter', style });
  return { family: 'Inter', style };
}

figma.ui.onmessage = async (msg) => {
  if (msg.type !== 'import-payload') return;

  try {
    const payload = JSON.parse(msg.rawJson);
    const opts = msg.options || {
      variables: true,
      textStyles: true,
      effectStyles: true,
      frames: true,
      icons: true,
      componentSets: true,
    };

    await figma.loadFontAsync({ family: 'Inter', style: 'Regular' });
    await figma.loadFontAsync({ family: 'Inter', style: 'Bold' });

    let varsCreated = 0;
    let textStylesCreated = 0;
    let effectsCreated = 0;
    let iconsCreated = 0;
    let componentSetsCreated = 0;
    const createdNodes = [];
    let cursorY = 0;

    // 1. Create Variables using strictly 1 mode per collection (Free-tier compatible).
    // Schema v1.2 payloads supply `variableCollections` (Light + optional Dark); older
    // payloads only have `variables` and continue to work unchanged.
    if (opts.variables) {
      const collections =
        Array.isArray(payload.variableCollections) && payload.variableCollections.length > 0
          ? payload.variableCollections
          : Array.isArray(payload.variables) && payload.variables.length > 0
            ? [{ name: `${payload.title || 'Tokenlift'} Tokens`, variables: payload.variables }]
            : [];

      for (const collectionSpec of collections) {
        const sourceVars = Array.isArray(collectionSpec.variables) ? collectionSpec.variables : [];
        if (sourceVars.length === 0) continue;
        const collection = figma.variables.createVariableCollection(
          collectionSpec.name || `${payload.title || 'Tokenlift'} Tokens`
        );
        const modeId = collection.modes[0].modeId;
        const seenNames = new Set();
        const isDark = collectionSpec.mode === 'dark';

        for (let i = 0; i < sourceVars.length; i++) {
          const v = sourceVars[i];
          let safeName = String(v.name || `token-${i + 1}`).replace(/[{}.$]/g, '-');
          if (seenNames.has(safeName)) safeName = `${safeName}-${i + 1}`;
          seenNames.add(safeName);

          if (v.type === 'FLOAT') {
            const variable = figma.variables.createVariable(`spacing/${safeName}`, collection, 'FLOAT');
            variable.setValueForMode(modeId, Number(v.valuePx) || 0);
            varsCreated += 1;
          } else if (v.hex) {
            const variable = figma.variables.createVariable(`color/${safeName}`, collection, 'COLOR');
            variable.setValueForMode(modeId, hexToRgb(v.hex));
            varsCreated += 1;
          }
        }

        // Render a Color Palette Swatch Sheet directly on canvas for immediate visual inspection
        const colorVars = sourceVars.filter((v) => v.type !== 'FLOAT' && v.hex);
        if (colorVars.length > 0) {
          const sheet = figma.createFrame();
          sheet.name = isDark ? 'Tokenlift / Dark Swatches' : 'Tokenlift / Color Swatches';
          sheet.layoutMode = 'HORIZONTAL';
          sheet.layoutWrap = 'WRAP';
          sheet.primaryAxisSizingMode = 'FIXED';
          sheet.counterAxisSizingMode = 'AUTO';
          sheet.resize(960, 120);
          sheet.itemSpacing = 16;
          sheet.counterAxisSpacing = 16;
          sheet.paddingTop = 24;
          sheet.paddingRight = 24;
          sheet.paddingBottom = 24;
          sheet.paddingLeft = 24;
          sheet.cornerRadius = 8;
          sheet.fills = [
            {
              type: 'SOLID',
              color: isDark ? { r: 0.16, g: 0.15, b: 0.14 } : { r: 0.98, g: 0.975, b: 0.96 },
            },
          ];
          sheet.y = cursorY;

          for (const cv of colorVars.slice(0, 18)) {
            const card = figma.createFrame();
            card.name = cv.name;
            card.layoutMode = 'VERTICAL';
            card.primaryAxisSizingMode = 'AUTO';
            card.counterAxisSizingMode = 'AUTO';
            card.itemSpacing = 6;
            card.paddingTop = 8;
            card.paddingRight = 8;
            card.paddingBottom = 8;
            card.paddingLeft = 8;
            card.cornerRadius = 6;
            card.fills = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }];

            const chip = figma.createRectangle();
            chip.resize(132, 56);
            chip.cornerRadius = 4;
            chip.fills = [{ type: 'SOLID', color: hexToRgb(cv.hex) }];
            card.appendChild(chip);

            const label = figma.createText();
            label.fontName = { family: 'Inter', style: 'Bold' };
            label.fontSize = 11;
            label.characters = `${cv.role || cv.name}\n${cv.hex}`;
            card.appendChild(label);

            sheet.appendChild(card);
          }

          figma.currentPage.appendChild(sheet);
          createdNodes.push(sheet);
          cursorY += sheet.height + 40;
        }
      }
    }

    // 2. Create Text Styles (with safe fallback to Inter)
    if (opts.textStyles && Array.isArray(payload.textStyles)) {
      for (const ts of payload.textStyles) {
        const fontName = await resolveSafeFont(ts.fontFamily, ts.fontWeight);
        const style = figma.createTextStyle();
        style.name = `Tokenlift/${ts.name}`;
        style.fontName = fontName;
        style.fontSize = Math.max(10, Number(ts.fontSize) || 16);
        if (ts.lineHeightPx && Number(ts.lineHeightPx) >= style.fontSize) {
          style.lineHeight = { value: Number(ts.lineHeightPx), unit: 'PIXELS' };
        }
        textStylesCreated += 1;
      }
    }

    // 3. Create Effect Styles (Shadows)
    if (opts.effectStyles && Array.isArray(payload.effectStyles)) {
      for (const eff of payload.effectStyles) {
        const style = figma.createEffectStyle();
        style.name = `Tokenlift/${eff.name}`;
        style.effects = [parseCssDropShadow(eff.cssShadow)];
        effectsCreated += 1;
      }
    }

    // 4. Create Auto-Layout Component Frames
    if (opts.frames && Array.isArray(payload.frames)) {
      for (const f of payload.frames) {
        const frame = figma.createFrame();
        frame.name = f.name;
        frame.layoutMode = f.layoutMode === 'HORIZONTAL' ? 'HORIZONTAL' : 'VERTICAL';
        frame.primaryAxisSizingMode = 'AUTO';
        frame.counterAxisSizingMode = 'AUTO';
        frame.itemSpacing = f.itemSpacing || 12;
        frame.paddingTop = f.paddingTop || 24;
        frame.paddingRight = f.paddingRight || 24;
        frame.paddingBottom = f.paddingBottom || 24;
        frame.paddingLeft = f.paddingLeft || 24;
        frame.cornerRadius = f.cornerRadius || 4;
        frame.y = cursorY;

        if (f.fills && f.fills[0] && f.fills[0].hex) {
          frame.fills = [{ type: 'SOLID', color: hexToRgb(f.fills[0].hex) }];
        }
        if (f.strokes && f.strokes[0] && f.strokes[0].hex) {
          frame.strokes = [{ type: 'SOLID', color: hexToRgb(f.strokes[0].hex) }];
          frame.strokeWeight = 1;
        }

        for (const child of f.children || []) {
          if (child.type === 'TEXT') {
            const text = figma.createText();
            text.fontName = {
              family: 'Inter',
              style: (child.fontWeight || 400) >= 600 ? 'Bold' : 'Regular',
            };
            text.fontSize = Math.max(10, child.fontSize || 16);
            text.characters = child.text || child.name;
            if (child.fillHex) {
              text.fills = [{ type: 'SOLID', color: hexToRgb(child.fillHex) }];
            }
            frame.appendChild(text);
          } else if (child.type === 'RECTANGLE') {
            const rect = figma.createRectangle();
            rect.resize(child.width || 140, child.height || 40);
            rect.cornerRadius = 4;
            if (child.fillHex) {
              rect.fills = [{ type: 'SOLID', color: hexToRgb(child.fillHex) }];
            }
            frame.appendChild(rect);
          }
        }

        figma.currentPage.appendChild(frame);
        createdNodes.push(frame);
        cursorY += frame.height + 32;
      }
    }

    // 5. Component State Matrix (schema v1.2+)
    if (opts.componentSets && Array.isArray(payload.componentSets) && payload.componentSets.length > 0) {
      const stateBoard = figma.createFrame();
      stateBoard.name = 'Tokenlift / Component States';
      stateBoard.layoutMode = 'VERTICAL';
      stateBoard.primaryAxisSizingMode = 'AUTO';
      stateBoard.counterAxisSizingMode = 'AUTO';
      stateBoard.itemSpacing = 12;
      stateBoard.paddingTop = 24;
      stateBoard.paddingRight = 24;
      stateBoard.paddingBottom = 24;
      stateBoard.paddingLeft = 24;
      stateBoard.cornerRadius = 8;
      stateBoard.fills = [{ type: 'SOLID', color: { r: 0.98, g: 0.975, b: 0.96 } }];
      stateBoard.y = cursorY;

      for (const set of payload.componentSets.slice(0, 16)) {
        const title = figma.createText();
        title.fontName = { family: 'Inter', style: 'Bold' };
        title.fontSize = 14;
        title.characters = `${set.name}`;
        stateBoard.appendChild(title);

        const statesRow = figma.createFrame();
        statesRow.name = `${set.name} States`;
        statesRow.layoutMode = 'HORIZONTAL';
        statesRow.primaryAxisSizingMode = 'AUTO';
        statesRow.counterAxisSizingMode = 'AUTO';
        statesRow.itemSpacing = 8;
        statesRow.fills = [];

        for (const state of set.states || []) {
          const chip = figma.createFrame();
          chip.name = state;
          chip.layoutMode = 'HORIZONTAL';
          chip.primaryAxisSizingMode = 'AUTO';
          chip.counterAxisSizingMode = 'AUTO';
          chip.paddingTop = 6;
          chip.paddingRight = 10;
          chip.paddingBottom = 6;
          chip.paddingLeft = 10;
          chip.cornerRadius = 4;
          chip.fills = [{ type: 'SOLID', color: { r: 0.93, g: 0.92, b: 0.9 } }];

          const stateLabel = figma.createText();
          stateLabel.fontName = { family: 'Inter', style: 'Regular' };
          stateLabel.fontSize = 11;
          stateLabel.characters = String(state);
          chip.appendChild(stateLabel);
          statesRow.appendChild(chip);
        }

        stateBoard.appendChild(statesRow);
        componentSetsCreated += 1;
      }

      figma.currentPage.appendChild(stateBoard);
      createdNodes.push(stateBoard);
      cursorY += stateBoard.height + 40;
    }

    // 6. Import Extracted SVG Vector Icons
    if (opts.icons && Array.isArray(payload.icons) && payload.icons.length > 0) {
      const iconBoard = figma.createFrame();
      iconBoard.name = 'Tokenlift / Vector Icons';
      iconBoard.layoutMode = 'HORIZONTAL';
      iconBoard.layoutWrap = 'WRAP';
      iconBoard.primaryAxisSizingMode = 'FIXED';
      iconBoard.counterAxisSizingMode = 'AUTO';
      iconBoard.resize(760, 80);
      iconBoard.itemSpacing = 16;
      iconBoard.counterAxisSpacing = 16;
      iconBoard.paddingTop = 20;
      iconBoard.paddingRight = 20;
      iconBoard.paddingBottom = 20;
      iconBoard.paddingLeft = 20;
      iconBoard.cornerRadius = 8;
      iconBoard.fills = [{ type: 'SOLID', color: { r: 0.97, g: 0.97, b: 0.96 } }];
      iconBoard.y = cursorY;

      for (const icon of payload.icons.slice(0, 24)) {
        try {
          const vec = figma.createNodeFromSvg(icon.svg);
          vec.name = icon.name || `icon-${iconsCreated + 1}`;
          iconBoard.appendChild(vec);
          iconsCreated += 1;
        } catch {
          // Skip malformed SVG gracefully without halting batch import
        }
      }

      if (iconsCreated > 0) {
        figma.currentPage.appendChild(iconBoard);
        createdNodes.push(iconBoard);
      } else {
        iconBoard.remove();
      }
    }

    if (createdNodes.length > 0) {
      figma.viewport.scrollAndZoomIntoView(createdNodes);
    }

    figma.ui.postMessage({
      type: 'done',
      message: `Imported ${varsCreated} variables (1-mode Free-tier ready), ${textStylesCreated} text styles, ${effectsCreated} effect styles, ${(payload.frames || []).length} frames, ${componentSetsCreated} component state sets, and ${iconsCreated} SVGs.`,
    });
  } catch (err) {
    figma.ui.postMessage({ type: 'error', message: err.message || String(err) });
  }
};
