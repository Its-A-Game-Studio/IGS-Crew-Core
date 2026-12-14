import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { auth } from '../lib/firebase';
import { FbxExportGuide } from './FbxExportGuide';
import { inspectFbx, inspectGlb, maxGlbBytes, textureLabel } from '../lib/glb';
import type { ProgressUpdate } from '../types/models';

const Viewer = lazy(() => import('./InfoView'));
const endpoint = import.meta.env.VITE_STUDIO_DRIVE_URL?.trim();
const configured = import.meta.env.MODE !== 'sandbox' &&
  /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint || '');
const button = 'text-xs font-semibold px-3 py-2 border border-current/25 cursor-pointer disabled:opacity-50 hover:border-current';
const message = (e: unknown) => e instanceof Error ? e.message : 'Could not read the model.';

async function drive(data: Record<string, unknown>) {
  if (!configured) throw new Error('Studio Drive is not connected in this environment.');
  if (!auth.currentUser) throw new Error('Sign in again to continue.');
  const token = await auth.currentUser.getIdToken();
  let response;
  try {
    const result = await fetch(endpoint, {
      method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ ...data, token }), signal: AbortSignal.timeout(100000),
    });
    if (!result.ok) throw new Error();
    response = await result.json();
  } catch {
    throw new Error('Drive did not confirm the request. Refresh the task before trying again.');
  }
  if (response.error) throw new Error(response.error);
  return response;
}

function inspect(bytes: Uint8Array, isFbx = false) {
  const decode = (data: Uint8Array) => new TextDecoder().decode(data);
  return isFbx ? inspectFbx(bytes, decode) : inspectGlb(bytes, decode);
}

function Preview({ file, isFbx }: { file: Blob; isFbx: boolean }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const href = URL.createObjectURL(file);
    setUrl(href);
    return () => URL.revokeObjectURL(href);
  }, [file]);
  return url ? <Suspense fallback={<p>Preparing 3D preview...</p>}><Viewer key={url} source={url} isFbx={isFbx} /></Suspense> : null;
}

type Attachment = NonNullable<ProgressUpdate['attachment']>;
type Props = { modelId: string; note: string; imageUrl: string; isUpdate?: boolean; busy: boolean;
  setBusy: (value: boolean) => void; onDone: () => void };
export function SubmissionForm({ modelId, note, imageUrl, isUpdate = false, busy, setBusy, onDone }: Props) {
  const [selection, setSelection] = useState<{file: File; info: Attachment}>();
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  async function choose(file: File) {
    setError(''); setSelection(undefined); setPreview(false); setReading(true);
    try {
      if (!/^[^\\/]{1,120}\.(glb|fbx)$/i.test(file.name) || file.size > maxGlbBytes)
        throw new Error('Choose a .glb or .fbx file up to 2 MB with a name of 120 characters or fewer.');
      const isFbx = /\.fbx$/i.test(file.name);
      const stats = inspect(new Uint8Array(await file.arrayBuffer()), isFbx);
      const detected = stats.textures as string[];
      setSelection({ file, info: { ...stats, fileName: file.name, size: file.size, detected,
        textures: detected.map(textureLabel) } });
    } catch (e) { setError(message(e)); }
    finally { setReading(false); }
  }
  const info = selection?.info;
  const isGlb = !!info && /\.glb$/i.test(info.fileName);
  async function submit() {
    if (!selection || busy) return;
    setBusy(true); setError('');
    try {
      const { file, info } = selection;
      const payload = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(file);
      });
      const result = await drive({ action: 'submit', modelId, fileName: file.name, payload,
        // Older Drive deployments require these fields even for files without textures.
        textures: info.textures, confirmed: true, imageUrl,
        note: note.trim() || (isUpdate ? 'Updated submission for review.' : 'Submitted for review.') });
      if (!result.id) throw new Error('Refresh the task to verify the submission.');
      setSelection(undefined); onDone();
    } catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }
  return <fieldset disabled={busy || reading} className="border-t border-current/15 pt-4 space-y-3 text-sm">
    <div className="flex items-center justify-between gap-2">
      <strong>{isUpdate ? 'Update submitted work' : 'Final submission'}</strong>
      <label className={button}>{info ? 'Replace file' : 'Choose GLB / FBX'}
        <input className="sr-only" type="file" accept=".glb,.fbx" onChange={e => {
          const file = e.target.files?.[0]; e.target.value = ''; if (file) void choose(file);
        }} />
      </label>
    </div>
    <div className="text-xs opacity-85 space-y-1 border-l-2 border-accent pl-3 py-0.5">
      <p>Choose a <strong>GLB</strong> or <strong>FBX</strong> file and submit. The 3D preview is optional.</p>
      <p>Up to 2 MB. Notes, screenshots and progress updates are optional.</p>
    </div>
    <FbxExportGuide compact />
    {!configured && <p className="text-amber-800 dark:text-amber-300" role="status">
      {import.meta.env.MODE === 'sandbox' ? 'Sandbox preview only. Drive uploads are off.' :
        'Studio Drive setup pending. You can inspect files locally.'}</p>}
    {selection && info && <>
      <div className="flex flex-wrap items-center gap-3">
        <strong className="break-all">{info.fileName}</strong>
        <span>{(info.size / 1048576).toFixed(2)} MB · {!isGlb ? 'FBX model' : `${info.triangles} triangles · ${info.materials} materials`}</span>
        <button type="button" className={button} onClick={() => setPreview(!preview)}>{preview ? 'Close preview' : '3D preview'}</button>
        <button type="button" className="underline cursor-pointer" onClick={() => setSelection(undefined)}>Remove</button>
      </div>
      {(info.triangles > 6000 || info.materials > 3) && <p className="text-amber-700 dark:text-amber-300">
        Above the building guideline of 6,000 triangles or 3 materials. Check this task’s budget.</p>}
      <button type="button" className={button + ' bg-accent text-ink'} disabled={!configured || busy}
        onClick={() => void submit()}>{busy ? 'Saving...' : isUpdate ? 'Update Submission' : 'Submit for Review'}</button>
      {preview && <Preview file={selection.file} isFbx={!isGlb} />}
    </>}
    {error && <p role="alert" className="text-red-700 dark:text-red-400">{error}</p>}
  </fieldset>;
}

export function SubmissionFile({ update, version }: {update: ProgressUpdate; version: number}) {
  const info = update.attachment!;
  const isFbx = /\.fbx$/i.test(info.fileName);
  const [model, setModel] = useState<Blob>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cache = useRef<Blob | null>(null);
  useEffect(() => () => { cache.current = null; }, []);
  async function open(download: boolean) {
    if (!download && model) { setModel(undefined); return; }
    setBusy(true); setError('');
    try {
      if (!cache.current) {
        const data = await drive({action:'download', modelId:update.modelId, id:update.id});
        const bytes = Uint8Array.from(atob(data.payload), c => c.charCodeAt(0));
        if (bytes.length !== info.size) throw new Error('File size mismatch.');
        inspect(bytes, isFbx);
        cache.current = new Blob([bytes], { type: isFbx ? 'application/octet-stream' : 'model/gltf-binary' });
      }
      if (download) {
        const link = document.createElement('a');
        const href = URL.createObjectURL(cache.current);
        link.href = href; link.download = info.fileName; link.click();
        setTimeout(() => URL.revokeObjectURL(href), 30000);
      } else setModel(cache.current);
    } catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }
  return <section className="mt-3 border-l-2 border-accent pl-4 space-y-2 text-sm">
    <strong className="break-all">V{version} · {info.fileName}</strong>
    <p>{(info.size / 1048576).toFixed(2)} MB · {isFbx ? 'FBX model' : `${info.triangles} triangles · ${info.materials} materials`}</p>
    {!isFbx && <div className="flex flex-wrap gap-2">{info.textures.length > 0 ? info.textures.map((name,i) =>
      <span key={i} title={info.detected[i]} className="bg-neutral-500/10 px-2 py-1 break-all">{name}</span>)
      : <span className="bg-neutral-500/10 px-2 py-1">No embedded textures</span>}</div>}
    <div className="flex gap-2">
      <button type="button" className={button} disabled={busy}
        onClick={() => void open(false)}>{model ? 'Close preview' : '3D preview'}</button>
      <button type="button" className={button} disabled={busy} onClick={() => void open(true)}>Download {isFbx ? 'FBX' : 'GLB'}</button></div>
    {busy && <p>Reading from Studio Drive...</p>}
    {error && <p role="alert">{error}</p>}
    {model && <Preview file={model} isFbx={isFbx} />}
  </section>;
}
