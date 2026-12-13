import { useEffect, useState } from 'react';
import * as E from '../engine';
import { useDocStore, useUiStore } from '../state/store';
import {
  addTileLayer,
  focusLayerAt,
  moveTileLayer,
  removeTileLayer,
  renameLayer,
  setLayerVoice,
  suggestedRatio,
  toggleLayerMute,
} from '../state/layers';
import { PHONE, useMedia } from './useMedia';
import { LayersIcon, SpeakerIcon, TrashIcon } from './Icons';

const RATIOS = [1, 2, 3, 4, 5, 6, 7, 8];

/**
 * Layers of tiles (engine/layers.ts): a button in the score's head (with the number of the layer
 * in focus once there are several) and a small panel: the layers in order, the one in focus
 * marked; each can be named, sound as the drum or the click, be muted, move or go. Under them,
 * a new layer in one tap, each beat in the ratio chosen.
 */
export function LayersButton({ text = false }: { text?: boolean }) {
  const open = useUiStore((s) => s.layersOpen);
  const set = useUiStore((s) => s.set);
  // one panel: from the settings on phones, from the score's head elsewhere
  const phone = useMedia(PHONE);
  const doc = useDocStore((s) => s.doc);
  const n = E.layerCount(doc);
  const f = E.focusOf(doc);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Element;
      if (!t.closest?.('.layers') && !t.closest?.('.bigplay')) set({ layersOpen: false });
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      set({ layersOpen: false });
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', esc, true);
    };
  }, [open, set]);
  const said = n > 1 ? `: ${n}, editing ${E.layerName(doc, f)}` : '';
  return (
    <span className="layers">
      {text ? (
        <button
          type="button"
          aria-expanded={open}
          aria-haspopup="dialog"
          data-testid="layers-field"
          onClick={() => set({ layersOpen: !open })}
        >
          {n > 1 ? `${n} layers, editing ${f + 1}…` : 'Add a layer…'}
        </button>
      ) : (
        <button
          type="button"
          className={`icon ghost layers-btn${n > 1 ? ' on' : ''}`}
          aria-expanded={open}
          aria-haspopup="dialog"
          data-testid="layers"
          title={`Layers of tiles${said}. Each has its own subdivision and sound (⌥1 … ⌥${E.MAX_LAYERS} to edit one).`}
          onClick={() => set({ layersOpen: !open })}
        >
          <LayersIcon />
          {n > 1 && (
            <span className="count-n" aria-hidden="true">
              {f + 1}
            </span>
          )}
          <span className="sr-only">Layers{said}</span>
        </button>
      )}
      {open && text === phone && <LayersPanel />}
    </span>
  );
}

function LayersPanel() {
  const doc = useDocStore((s) => s.doc);
  const layers = E.layersOf(doc);
  const f = E.focusOf(doc);
  const [ratio, setRatio] = useState(() => suggestedRatio(doc));
  const full = layers.length >= E.MAX_LAYERS;
  return (
    <div className="layers-pop" role="dialog" aria-label="Layers of tiles">
      <ol className="layer-list" data-testid="layer-list">
        {layers.map((l, k) => (
          <LayerRow key={l.id} k={k} focus={k === f} last={k === layers.length - 1} />
        ))}
      </ol>
      <div className="layer-add">
        <span className="layer-add-lbl" id="layer-add-lbl">
          {full ? `At most ${E.MAX_LAYERS} layers` : 'A new layer, each beat in'}
        </span>
        {!full && (
          <div className="layer-add-row">
            <div
              className="segs text layer-ratios"
              role="radiogroup"
              aria-labelledby="layer-add-lbl"
            >
              {RATIOS.map((r) => (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  aria-checked={ratio === r}
                  className="mono"
                  onClick={() => setRatio(r)}
                >
                  {r}
                  <span className="sr-only">{r === 1 ? " pulse" : " pulses"}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="primary layer-add-btn"
              data-testid="add-layer"
              onClick={() => addTileLayer(ratio)}
            >
              Add
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function LayerRow({ k, focus, last }: { k: number; focus: boolean; last: boolean }) {
  const doc = useDocStore((s) => s.doc);
  const l = E.layersOf(doc)[k]!;
  const many = E.layerCount(doc) > 1;
  const view = E.layerView(doc, k);
  const ratios = [...new Set(view.meter.subdivision)];
  const tiles = view.items.filter((x) => x.kind === 'sound').length;
  const [name, setName] = useState(l.name);
  const [asked, setAsked] = useState(false);
  useEffect(() => setName(l.name), [l.name]);
  useEffect(() => {
    if (!asked) return;
    const t = window.setTimeout(() => setAsked(false), 3000);
    return () => clearTimeout(t);
  }, [asked]);
  const label = l.name || `Layer ${k + 1}`;
  return (
    <li className={`layer-row${focus ? ' focus' : ''}${l.muted ? ' muted' : ''}`}>
      <button
        type="button"
        className="layer-pick"
        aria-pressed={focus}
        data-testid={`layer-${k + 1}`}
        title={focus ? `Editing ${label}` : `Edit ${label} (⌥${k + 1})`}
        onClick={() => focusLayerAt(k)}
      >
        <span className="layer-num mono" aria-hidden="true">
          {k + 1}
        </span>
        <span className="layer-what">
          <span className="sr-only">{label}: </span>
          {ratios
            .slice(0, 3)
            .map((r) => `${r}:1`)
            .join(' ')}
          {ratios.length > 3 ? ' …' : ''} · {tiles} {tiles === 1 ? 'tile' : 'tiles'}
          {focus && <span className="sr-only"> (editing)</span>}
        </span>
      </button>
      <input
        className="layer-name"
        dir="auto"
        value={name}
        placeholder={`Layer ${k + 1}`}
        aria-label={`Name of layer ${k + 1}`}
        maxLength={E.MAX_LAYER_NAME}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => renameLayer(k, name)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            e.stopPropagation();
            setName(l.name);
          }
        }}
      />
      <div className="layer-tools">
        <div className="segs text layer-voice" role="radiogroup" aria-label={`Sound of ${label}`}>
          {(['drum', 'click'] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={l.voice === v}
              onClick={() => setLayerVoice(k, v)}
            >
              {v === 'drum' ? 'Drum' : 'Click'}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="icon ghost"
          aria-pressed={!!l.muted}
          aria-label={`Mute ${label}`}
          title={l.muted ? `${label} is muted. Tap to hear it.` : `Mute ${label}`}
          onClick={() => toggleLayerMute(k)}
        >
          <SpeakerIcon off={!!l.muted} />
        </button>
        {many && (
          <>
            <button
              type="button"
              className="icon ghost"
              aria-label={`Move ${label} up`}
              disabled={k === 0}
              onClick={() => moveTileLayer(k, -1)}
            >
              ↑
            </button>
            <button
              type="button"
              className="icon ghost"
              aria-label={`Move ${label} down`}
              disabled={last}
              onClick={() => moveTileLayer(k, 1)}
            >
              ↓
            </button>
            <button
              type="button"
              className={`icon ghost layer-remove${asked ? ' asked' : ''}`}
              aria-label={asked ? `Remove ${label}? Tap again` : `Remove ${label}`}
              title={asked ? 'Tap again to remove it' : `Remove ${label}`}
              onClick={() => (asked ? removeTileLayer(k) : setAsked(true))}
            >
              <TrashIcon />
              {asked && <span className="layer-ask">?</span>}
            </button>
          </>
        )}
      </div>
    </li>
  );
}
