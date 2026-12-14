import { useState } from 'react';
import { useWorkspace, type CreateModelInput } from '../context/WorkspaceContext';
import { compressImageFile } from '../lib/studioUtils';
import { FIELD_LIMITS, MODEL_CATEGORIES, MODEL_PRIORITIES, type ModelCategory, type ModelPriority } from '../types/models';

type Photo = { filename: string; url: string };
type Pair = { name: string; images: Photo[] };
type Props = { onBack: () => void; onClose: () => void; onPublished: () => void };
const field = 'min-w-0 w-full border border-current/25 bg-white dark:bg-[#1a1a18] p-2 text-sm';
const action = 'cursor-pointer border border-current/25 px-3 py-2 font-semibold disabled:opacity-50';

export function QuickTasks({ onBack, onClose, onPublished }: Props) {
  const { models, createModelBatch } = useWorkspace();
  const [pairs, setPairs] = useState<Pair[]>([]);
  const [category, setCategory] = useState<ModelCategory>('Architecture');
  const [priority, setPriority] = useState<ModelPriority>('Medium');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [review, setReview] = useState(false);
  const photos = pairs.flatMap(pair => pair.images);
  const names = pairs.map(pair => pair.name.trim().toLowerCase());
  const duplicate = names.find((name, i) => names.indexOf(name) !== i ||
    models.some(model => model.name.trim().toLowerCase() === name));
  const issue = names.includes('') ? 'Name each task before review.' :
    duplicate ? 'This task name is already in use. Rename or remove “' + duplicate + '”.' : '';

  async function choose(files: File[]) {
    if (!files.length) return;
    setError('');
    if (files.length % 2 || files.length > 16) {
      setError('Choose two images per task, up to 16 images at once.');
      return;
    }
    const added: Pair[] = [];
    files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    try {
      for (const [i, file] of files.entries()) {
        setBusy('Preparing image ' + (i + 1) + ' of ' + files.length);
        if (i % 2 === 0) {
          const name = file.name.replace(/\.[^.]+$/, '').replace(/[-_ ]+(iso(metric)?|front|cover|0?1)$/i, '');
          added.push({ name: name.replaceAll('_', ' ').slice(0, FIELD_LIMITS.modelNameMax), images: [] });
        }
        const url = await compressImageFile(file, 1800, 0.88);
        added[added.length - 1].images.push({ filename: file.name, url });
      }
      setPairs(added);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not prepare images.');
    } finally { setBusy(''); }
  }

  // Optional local staging folder, excluded from production assets and source control.
  async function loadLocalPairs() {
    setBusy('Reading local images…');
    setError('');
    try {
      const folder = '/.temp/quick-tasks/';
      const names: unknown = await (await fetch(folder + 'images.json', { cache: 'no-store' })).json();
      if (!Array.isArray(names) || !names.length || names.length > 16 ||
        !names.every(name => typeof name === 'string' && /^[^/\\]+\.(png|webp|jpe?g)$/i.test(name))) {
        throw new Error();
      }
      const files = [];
      for (const name of names) {
        const response = await fetch(folder + encodeURIComponent(name));
        if (!response.ok) throw new Error();
        const blob = await response.blob();
        files.push(new File([blob], name, { type: blob.type }));
      }
      await choose(files);
    } catch {
      setError('No staged images found. Choose image files above instead.');
    } finally { setBusy(''); }
  }

  function swap(a: number, b: number) {
    [photos[a], photos[b]] = [photos[b], photos[a]];
    setPairs(pairs.map((pair, i) => ({ ...pair, images: photos.slice(i * 2, i * 2 + 2) })));
  }

  async function publish() {
    if (!review || busy || issue || !pairs.length) return;
    setBusy('Publishing tasks…');
    setError('');
    try {
      const tasks = pairs.map(({ name, images: [iso, views] }): CreateModelInput => ({
        name: name.trim(), category, priority, deadline: '', assignedTo: '', assignedToName: '',
        description: 'Model ' + name.trim() + ' using the isometric reference for the overall form and the combined views for details on each side.',
        modelingRequirements: '', polycount: '', textureRequirements: 'Texturing is recommended. Embedding textures is optional.',
        scaleAndNotes: '', thumbnailUrl: iso.url,
        initialReferences: [
          { category: 'Front', caption: 'Isometric view', imageUrl: iso.url },
          { category: 'Side', caption: 'Combined views of all sides', imageUrl: views.url },
        ],
      }));
      await createModelBatch(tasks);
      onPublished();
    } catch {
      setError('Could not publish the batch. Check your connection and management access, then try again.');
    } finally { setBusy(''); }
  }

  return <div role="dialog" aria-modal="true" aria-label="Quick create tasks"
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 text-sm">
    <fieldset disabled={!!busy} className="min-w-0 w-full max-w-3xl bg-white dark:bg-[#1a1a18]">
      <div className="flex flex-col max-h-[90vh]">
      <header className="flex items-center justify-between p-4 border-b border-current/15">
        <h2 className="font-hand text-3xl">{review ? 'Review tasks' : 'Quick create'}</h2>
        <button type="button" className={action} onClick={onClose}>Close</button>
      </header>
      <div className="min-h-0 overflow-y-auto p-4 space-y-4">
        {!review && <>
          <p>Choose up to eight pairs. Images are paired in filename order. Use matching names like
            <strong> Cafe_iso.png</strong> and <strong>Cafe_views.png</strong>. Choose another image below a preview to swap positions.</p>
          <input className={field} type="file" accept="image/png,image/jpeg,image/webp" multiple aria-label="Choose image pairs"
            onChange={e => { const files = Array.from(e.target.files ?? []); e.target.value = ''; void choose(files); }} />
          {import.meta.env.DEV && location.hostname === 'localhost' && <button type="button"
            className={action} onClick={loadLocalPairs}>Load staged images</button>}
          <div className="grid grid-cols-2 gap-3">
            <label>Category<select className={field} value={category} onChange={e => setCategory(e.target.value as ModelCategory)}>
              {MODEL_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
            <label>Priority<select className={field} value={priority} onChange={e => setPriority(e.target.value as ModelPriority)}>
              {MODEL_PRIORITIES.map(p => <option key={p}>{p}</option>)}</select></label>
          </div>
        </>}
        <p>Available · Unassigned · No deadline {review && ' · ' + category + ' · ' + priority + ' priority'}</p>
        {pairs.map((pair, i) => <section key={i} className="border border-current/20 p-3 space-y-2">
          {review ? <h3 className="font-semibold">{pair.name}</h3> : <div className="flex gap-2">
            <input className={field} aria-label={'Task ' + (i + 1)} maxLength={FIELD_LIMITS.modelNameMax} value={pair.name}
              onChange={e => setPairs(pairs.map((p, j) => j === i ? { ...p, name: e.target.value } : p))} />
            <button type="button" className={action} onClick={() => setPairs(pairs.filter((_, j) => i !== j))}>Remove</button>
          </div>}
          <div className="grid grid-cols-2 gap-3">
            {pair.images.map((photo, j) => <div key={j} className="min-w-0">
              <p className="text-xs mb-1">{j ? 'All sides' : 'Isometric · Cover'}</p>
              <img src={photo.url} alt={photo.filename} className="w-full aspect-video object-contain bg-neutral-100" />
              {!review && <select className={field} aria-label={'Image ' + (2*i+j+1)} value={2*i+j}
                onChange={e => swap(2*i+j, Number(e.target.value))}>
                {photos.map((p, k) => <option key={k} value={k}>{p.filename}</option>)}
              </select>}
            </div>)}
          </div>
        </section>)}
      </div>
      <footer className="border-t border-current/15 p-4 space-y-2">
        {busy && <p role="status">{busy}</p>}
        {(issue || error) && <p role="alert" className="text-red-600 dark:text-red-300">{issue || error}</p>}
        <div className="flex justify-between gap-2">
          <button type="button" className={action} onClick={review ? () => setReview(false) : onBack}>{review ? 'Edit pairs' : 'Single task'}</button>
          <button key={review ? "publish" : "review"} type="button" className={action + ' bg-accent text-ink'} disabled={!pairs.length || !!issue || !!error && !review}
            onClick={review ? publish : () => setReview(true)}>{review ? 'Publish' : 'Review'} {pairs.length} {pairs.length === 1 ? 'task' : 'tasks'}</button>
        </div>
      </footer>
      </div>
    </fieldset>
  </div>;
}
