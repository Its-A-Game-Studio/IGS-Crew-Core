export function FbxExportGuide({ compact = false }: { compact?: boolean }) {
  const steps = <ol className="list-decimal space-y-2 pl-5 marker:font-semibold">
    <li>Save each image with its shared atlas filename. Keep the Image Texture node connected
      to the material and leave the material assigned to the mesh. Renaming a material alone
      won’t change the image filename.</li>
    <li>Select the model in Blender and choose <strong>File → Export → FBX (.fbx)</strong>.
      Set <strong>Batch Mode</strong> to <strong>Off</strong>. For a static model, enable
      <strong> Selected Objects</strong> and select <strong>Mesh</strong> under Object Types.</li>
    <li>Change <strong>Path Mode</strong> from Auto to <strong>Strip</strong> (filename only).
      Leave <strong>Embed Textures</strong> off. It’s normal for the embed button to be
      disabled in Strip mode. Auto can keep folder paths, and Copy can create extra files.</li>
    <li>Under <strong>Transform</strong>, use <strong>Scale 1.00</strong>,
      <strong> Apply Scalings → FBX Units Scale</strong>, <strong>−Z Forward</strong> and
      <strong> Y Up</strong>. For static meshes, enable Apply Unit, Use Space Transform
      and Apply Transform.</li>
    <li>Click <strong>Export FBX</strong> and upload only the <strong>.fbx</strong> file
      (up to 2 MB). The preview may show plain materials. The shared images can be
      linked again by filename.</li>
  </ol>;

  return <section className={compact ? 'text-xs leading-relaxed' : 'mt-8 border border-current/15 p-5 text-sm leading-relaxed'}>
    {!compact && <h2 className="font-hand text-3xl font-semibold mb-3">Blender FBX export settings</h2>}
    <p className="border-l-2 border-accent pl-3 mb-3">
      <strong>FBX · Path Mode → Strip</strong> keeps texture filenames such as <code>Goa_Walls.png</code> without
      including the folder path or image data. Texturing is recommended and optional.
    </p>
    {compact ? <details>
      <summary className="cursor-pointer font-semibold underline underline-offset-4">Blender FBX export settings</summary>
      <div className="mt-3">{steps}</div>
    </details> : steps}
  </section>;
}
