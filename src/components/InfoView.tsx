import { useEffect, useRef, useState } from 'react';
import { FbxExportGuide } from './FbxExportGuide';
import { RotateCcw, Boxes, Maximize2, Minimize2, Download, Car, User } from 'lucide-react';
import { createInspector, paintAtlas, type Building, type Selection, type WireMode } from '../lib/buildingInspector';

const button = 'cursor-pointer border border-current/20 px-3 py-2 text-xs font-semibold hover:border-current aria-pressed:bg-accent aria-pressed:text-ink';
const labels = ['Baga Beach Club', 'Chandni Chowk'];
const sizeReferences = [
  {
    id: 'vehicle',
    category: 'Vehicle',
    title: 'Vehicle Size Reference',
    fileName: 'CarSizeRef.glb',
    sizeLabel: '3.7 KB · GLB',
    description: 'Standard car scale reference for matching vehicle, parking, and street-level proportions.',
    icon: Car,
  },
  {
    id: 'character',
    category: 'Character',
    title: 'Character Size Reference',
    fileName: 'UdayCharacterSize.glb',
    sizeLabel: '132 KB · GLB',
    description: 'Standard human character scale reference for matching doorways, furniture, and prop heights.',
    icon: User,
  },
] as const;

function Atlas({ building, pick, select }: {
  building: Building; pick: Selection; select: (selection: Selection) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [overlay, setOverlay] = useState(true);
  const [zoom, setZoom] = useState(1);
  const { surface, uv } = pick;
  const image = surface.material.map?.image as ImageBitmap | HTMLImageElement | undefined;
  useEffect(() => {
    if (canvas.current && image) paintAtlas(canvas.current, surface, overlay);
  }, [surface, overlay, image]);
  useEffect(() => {
    const el = canvas.current;
    if (!el || !image) return;
    const parent = el.parentElement!.parentElement!;
    parent.scrollTo(el.offsetWidth * (uv?.x ?? .5) - parent.clientWidth / 2,
      el.offsetHeight * (uv?.y ?? .5) - parent.clientHeight / 2);
  }, [pick, zoom, image]);
  return <aside className="p-5 min-w-0">
    <div className="flex justify-between items-center gap-2">
      <h2 className="font-bold text-lg">Texture atlas</h2>
      {image && <button className={button} aria-pressed={overlay} onClick={() => setOverlay(!overlay)}>UV lines</button>}
    </div>
    <select className="mt-4 w-full border border-current/20 p-2 text-sm bg-white dark:bg-[#1a1a18]"
      aria-label="Material and texture" value={building.surfaces.indexOf(surface)}
      onChange={e => select({ surface: building.surfaces[Number(e.target.value)] })}>
      {building.surfaces.map(({material}, i) =>
        <option key={i} value={i}>{material.name || `Material ${i + 1}`} · {material.map?.name || 'No texture'}</option>)}
    </select>
    {image ? <>
      <div className="mt-3 overflow-auto bg-[#232426] max-h-[420px]" style={{aspectRatio: image.width / image.height}}>
        <div className="relative" style={{width: zoom * 100 + '%'}}>
          <canvas ref={canvas} className="w-full block" aria-label="Texture and UV mapping" />
          {uv && <span className="absolute -translate-1/2 size-4 rounded-full border-[3px] border-white ring-2 ring-black bg-red-500"
            style={{ left: uv.x * 100 + '%', top: uv.y * 100 + '%' }} />}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 mt-3 text-xs">
        <span>{image.width} × {image.height} px</span>
        <div>{[1,2,4].map(n => <button className={button} key={n} aria-pressed={zoom === n}
          onClick={() => setZoom(n)}>{n}×</button>)}</div>
      </div>
      <p className="mt-3 text-sm" aria-live="polite">{uv
        ? 'Selected point · U ' + uv.x.toFixed(3) + '   V ' + uv.y.toFixed(3)
        : 'Click the model to locate a surface on its atlas.'}</p>
    </> : <p className="mt-4 text-sm opacity-75">No texture atlas is available for this material.</p>}
  </aside>;
}

export default function InfoView({ source, isFbx = false }: { source?: string; isFbx?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewer = useRef<ReturnType<typeof createInspector> | null>(null);
  const [models, setModels] = useState<Building[]>([]);
  const [pick, select] = useState<Selection>();
  const [wire, setWire] = useState(false);
  const [mode, setMode] = useState<WireMode>('Solid');
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') setExpanded(false);
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [expanded]);
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  const current = models.find(b => pick && b.surfaces.includes(pick.surface));

  useEffect(() => {
    let active = true;
    async function init() {
      const instance = viewer.current = createInspector(canvas.current!, select);
      const buildings = await instance.load(source, isFbx);
      if (active) {
        setModels(buildings);
        instance.show(buildings[0]);
      }
    }
    init().catch(err => {
      if (active) { console.error(err); setError(true); }
    });
    return () => { active = false; viewer.current?.dispose(); viewer.current = null; };
  }, [attempt, source, isFbx]);

  return <div className={source ? "font-ui" : "max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 py-8 font-ui"}>
    {!source && <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
      <h1 className="font-hand text-4xl font-semibold">Building reference</h1>
      <div>{models.map((model,i) => <button key={model.root.uuid} className={button}
        aria-pressed={current === model} onClick={() => viewer.current?.show(model)}>{labels[i]}</button>)}</div>
    </div>}
    <section className="grid lg:grid-cols-[1fr_36%] border border-current/15 bg-white dark:bg-[#1a1a18]">
      {expanded && <div aria-hidden className="min-h-[540px]" />}
      <div className={`${expanded ? 'fixed inset-0 z-[100]' : 'relative min-w-0 min-h-[420px] sm:min-h-[540px]'} text-white ${wire && mode !== 'Textured'
        ? 'bg-[linear-gradient(155deg,#fffef9,#f7f4ee_45%,#bfbcb8)]' : 'bg-[radial-gradient(ellipse_at_center,#4a5157,#191c20)]'}`}>
        <canvas className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing" ref={canvas} aria-label="Interactive 3D model" />
        {current ? <>
          <div className="absolute left-4 top-4 right-16 flex flex-wrap gap-2">
            <button className={button + ' bg-black/80'} aria-pressed={wire} onClick={() => {
              viewer.current?.wireframe(wire ? null : mode); setWire(!wire);
            }}><Boxes className="inline size-4 mr-2" />Wireframe</button>
            {wire && <div role="group" aria-label="Wireframe style" className="inline-flex bg-[#202327]">
              {(['Transparent', 'Solid', 'Textured'] as const).map(style =>
                <button key={style} className={button} aria-pressed={mode === style} onClick={() => {
                  viewer.current?.wireframe(style); setMode(style);
                }}>{style}</button>)}
            </div>}
            <button className={button + ' bg-black/80'} onClick={() => viewer.current?.reset()}>
              <RotateCcw className="inline size-4 mr-2" />Reset view</button>
          </div>
          <button className={button + ' absolute right-4 top-4 bg-black/80'}
            aria-label={expanded ? 'Exit full view' : 'Expand 3D view'} onClick={() => setExpanded(!expanded)}>
            {expanded ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </button>
          <div className="absolute bottom-0 inset-x-0 p-4 bg-gradient-to-t from-black/80 text-xs pointer-events-none flex flex-wrap justify-between gap-2">
            <strong>{current.triangles.toLocaleString('en-US')} triangles · {current.surfaces.length} materials</strong>
            <span>Drag to orbit · Scroll or pinch to zoom · Right-drag to pan</span>
          </div>
        </> : <div className="absolute inset-0 grid place-content-center p-5 text-center" role="status">
          {error ? <>Couldn’t load the model. Check your connection and WebGL support.
            <button className={button} onClick={() => { setError(false); retry(attempt + 1); }}>Retry</button></> : 'Loading buildings…'}
        </div>}
      </div>
      {current && pick && <Atlas building={current} pick={pick} select={select} />}
    </section>
    {!source && <>
    <h2 className="font-hand text-3xl mt-8 mb-4">Size reference models</h2>
    <div className="grid md:grid-cols-2 gap-4">
      {sizeReferences.map((ref) => {
        const Icon = ref.icon;
        return (
          <section
            key={ref.id}
            className="border border-current/15 bg-white dark:bg-[#1a1a18] p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs opacity-75">
                <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wide">
                  <Icon className="size-4" />
                  {ref.category}
                </span>
                <span>{ref.sizeLabel}</span>
              </div>
              <h3 className="font-bold text-lg">{ref.title}</h3>
              <p className="text-sm leading-relaxed opacity-85">{ref.description}</p>
            </div>
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-current/10">
              <code className="text-xs opacity-75 truncate">{ref.fileName}</code>
              <a
                href={`${import.meta.env.BASE_URL}${ref.fileName}`}
                download={ref.fileName}
                className={button + ' inline-flex items-center gap-2 bg-accent text-ink shrink-0'}
              >
                <Download className="size-3.5" />
                Download GLB
              </a>
            </div>
          </section>
        );
      })}
    </div>
    <FbxExportGuide />
    <h2 className="font-hand text-3xl mt-8 mb-4">Modeling guidelines</h2>
    <div className="grid md:grid-cols-3 gap-6 text-sm leading-relaxed">
      <section><h3 className="font-bold mb-2">01. Stay under 6,000 polygons</h3>
        Spend geometry on entrances, gates, parking and pillars at street level. Use textured planes for upper-floor windows, balconies, AC units and grilles. Keep roofs simple. Check the triangulated export too.</section>
      <section><h3 className="font-bold mb-2">02. Use the shared atlases</h3>
        Open the texture link in your task. Map wall faces to the wall atlas and openings to the window and door atlas. Align UV islands with each detail, keep scale consistent and leave padding to prevent texture bleed. Stack identical repeats.</section>
      <section><h3 className="font-bold mb-2">03. Reuse materials</h3>
        Aim for two shared materials. Add a third only when needed. Remove unused slots and hidden faces to reduce draw calls and triangle count. Work in meters with the pivot at the base center.</section>
    </div>
    </>}
  </div>;
}

