function cleanLabel(value, fallback) {
  return String(value || '').replace(/[\\/:*?"<>|\x00-\x1f]+/g,' ').replace(/\s+/g,' ').trim()
    .replace(/\.(glb|fbx)$/i,'').replace(/^[. ]+|[. ]+$/g,'') || fallback;
}
function children(parent, folders) {
  const items = [];
  let pageToken;
  do {
    const page = Drive.Files.list({
      q:"'" + parent + "' in parents and trashed = false and mimeType " +
        (folders ? '=' : '!=') + " 'application/vnd.google-apps.folder'",
      fields:'nextPageToken,files(id,name,appProperties,ownedByMe,driveId)',
      supportsAllDrives:true,includeItemsFromAllDrives:true,pageSize:500,
      ...(pageToken ? {pageToken} : {})
    });
    items.push(...(page.files || []));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return items;
}
function artistFolder(uid, displayName) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const dirs = children(folderId,true);
    const own = dirs.find(f => f.appProperties?.studioArtist === uid && (f.ownedByMe || f.driveId));
    const label = cleanLabel(displayName,'Artist');
    let name = label;
    let n = 2;
    while (dirs.some(d => d.id !== own?.id && d.name.toLowerCase() === name.toLowerCase())) name = label + ' (' + n++ + ')';
    if (own) {
      if (own.name !== name) Drive.Files.update({name},own.id,null,{supportsAllDrives:true});
      return own.id;
    }
    return Drive.Files.create({name,parents:[folderId],mimeType:'application/vnd.google-apps.folder',
      appProperties:{studioArtist:uid}},null,{supportsAllDrives:true,fields:'id'}).id;
  } finally { lock.releaseLock(); }
}
function listRecords(path) {
  let token;
  const records = [];
  do {
    const response = firestore('/'+path+'?pageSize=300'+(token ? '&pageToken='+encodeURIComponent(token) : ''));
    requireStudio(response.getResponseCode() === 200,'Could not list studio records.');
    const page = JSON.parse(response.getContentText());
    records.push(...(page.documents || []));
    token = page.nextPageToken;
  } while (token);
  return records;
}
function versions(path) {
  return listRecords(path+'/submissionFiles').sort((a,b)=>a.createTime.localeCompare(b.createTime));
}
function modelName(title, artist, revision, ext) {
  return [cleanLabel(title,'Model'),cleanLabel(artist,'Artist'),'V'+String(revision).padStart(2,'0')].join(' - ')+(ext || '.glb');
}
function validParent(file, record) {
  const parent = file.parents?.[0];
  if (!parent || (record.folder && record.folder !== parent)) return false;
  if (parent === folderId) return !record.folder;
  const dir = Drive.Files.get(parent,{supportsAllDrives:true,fields:'parents,trashed,appProperties'});
  return !dir.trashed && dir.parents?.includes(folderId) && dir.appProperties?.studioArtist === record.authorId;
}
// Run from the editor only. Skip unrelated files and require matching private records.
function organizeStudio() {
  checkFolder();
  const members = listRecords('members').filter(doc => doc.fields.workspaceId.stringValue==='studio-main' && doc.fields.active.booleanValue);
  for (const doc of members) artistFolder(doc.fields.uid.stringValue,doc.fields.displayName.stringValue);
  let moved = 0;
  for (const file of children(folderId,false)) {
    const {modelId,submission} = file.appProperties || {};
    if (!validId(modelId) || !validId(submission)) continue;
    const path = 'models/'+modelId;
    const record = readDoc(path+'/submissionFiles/'+submission).data;
    if (record.driveId !== file.id || !validId(record.authorId)) continue;
    const updatePath = path+'/updates/'+submission;
    const update = readDoc(updatePath);
    requireStudio(update.data.authorId===record.authorId && update.data.attachment,'Unexpected submission.');
    const index = versions(path).findIndex(d => d.name.endsWith('/'+submission));
    requireStudio(index>=0,'No matching version.');
    const artist = members.find(d => d.fields.uid.stringValue===record.authorId)?.fields.displayName.stringValue || update.data.authorName;
    const folder = artistFolder(record.authorId,artist);
    const ext = /\.fbx$/i.test(String(update.data.attachment.fileName || '')) ? '.fbx' : '.glb';
    const name = modelName(readDoc(path).data.name,artist,index+1,ext);
    const writes = [{update:{name:database+'/'+updatePath,fields:fields({attachment:{fileName:name}})},
      updateMask:{fieldPaths:['attachment.fileName']},currentDocument:{updateTime:update.updateTime}}];
    requireStudio(firestore(':commit',{writes}).getResponseCode()===200,'Could not update file label.');
    Drive.Files.update({name},file.id,null,{addParents:folder,removeParents:folderId,supportsAllDrives:true});
    requireStudio(download({modelId,id:submission},record.authorId,path).payload.length>0,'Download check failed.');
    moved++;
  }
  console.log('Active profiles: '+members.length+'. Moved and verified: '+moved);
}
