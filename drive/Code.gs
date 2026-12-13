// This script runs as the studio account. Never accept a client-supplied Drive ID.
const folderId = '1LsOOBG1oa8y_XENMV7lqRGcy-fDWWi2p';
const database = 'projects/' + firebase.projectId + '/databases/' + firebase.firestoreDatabaseId + '/documents';
const base = 'https://firestore.googleapis.com/v1/' + database;
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
function requireStudio(ok, message) {
  if (!ok) throw new Error('Studio: ' + message);
}
function firestore(path, body) {
  return UrlFetchApp.fetch(base + path, {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true,
    ...(body ? { method: 'post', contentType: 'application/json', payload: JSON.stringify(body) } : {})
  });
}
function readDoc(path) {
  const response = firestore('/' + path);
  requireStudio(response.getResponseCode() === 200, 'Record unavailable. Check membership or task access.');
  const doc = JSON.parse(response.getContentText());
  const data = {};
  for (const key of Object.keys(doc.fields)) data[key] = Object.values(doc.fields[key])[0];
  requireStudio(data.workspaceId === 'studio-main', 'Wrong workspace.');
  return { data, updateTime: doc.updateTime };
}
function identity(idToken) {
  requireStudio(typeof idToken === 'string' && idToken.length < 8192, 'Sign in again.');
  const encoded = idToken.split('.')[1];
  const padded = encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '=');
  const claims = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(padded)).getDataAsString());
  requireStudio(validId(claims.sub) && claims.aud === firebase.projectId &&
    claims.iss === 'https://securetoken.google.com/' + firebase.projectId &&
    claims.email_verified === true && claims.exp > Date.now()/1000, 'Verified studio sign-in required.');
  // Firestore verifies the original Firebase ID token and applies its security rules.
  const response = UrlFetchApp.fetch(base + '/members/' + claims.sub, {
    headers:{Authorization:'Bearer ' + idToken}, muteHttpExceptions:true
  });
  requireStudio(response.getResponseCode() === 200, 'Sign in again to access submissions.');
  return claims.sub;
}
function memberFor(uid) {
  const member = readDoc('members/' + uid).data;
  requireStudio(member.active === true && member.uid === uid && ['owner','manager','modeler'].includes(member.role),
    'Active studio membership required.');
  if (member.role !== 'owner') {
    requireStudio(validId(member.inviteId), 'Invitation required.');
    const invite = readDoc('invites/' + member.inviteId).data;
    requireStudio(invite.status === 'accepted' && invite.acceptedBy === uid, 'Membership has ended.');
  }
  return member;
}
function checkFolder() {
  const folder = Drive.Files.get(folderId, {supportsAllDrives:true, fields:'name,driveId,ownedByMe,trashed,mimeType,capabilities(canAddChildren)'});
  requireStudio(folder.driveId || folder.ownedByMe === true, 'Use the folder owner account to deploy this script.');
  requireStudio(!folder.trashed && folder.mimeType === 'application/vnd.google-apps.folder' &&
    folder.capabilities.canAddChildren, 'Select a writable studio folder.');
  let pageToken;
  do {
    const page = Drive.Permissions.list(folderId, {supportsAllDrives:true, ...(pageToken ? {pageToken} : {}),
      fields:'nextPageToken,permissions(type)', pageSize:100});
    requireStudio(!(page.permissions || []).some(p => ['anyone','domain'].includes(p.type)),
      'Set Drive General access to Restricted before using this folder.');
    pageToken = page.nextPageToken;
  } while (pageToken);
  return folder.name;
}
function verifySetup() {
  const name = checkFolder();
  const response = firestore('/members?pageSize=1');
  requireStudio(response.getResponseCode() === 200, 'Studio account needs Firestore database access.');
  console.log('Ready: ' + name);
}
function fields(obj) {
  const output = {};
  for (const [key, value] of Object.entries(obj)) {
    if (typeof value === 'string') output[key] = {stringValue:value};
    else if (typeof value === 'number') output[key] = {integerValue:String(value)};
    else if (Array.isArray(value)) output[key] = {arrayValue:{values:value.map(stringValue => ({stringValue}))}};
    else output[key] = {mapValue:{fields:fields(value)}};
  }
  return output;
}
function createDoc(path, data) {
  return {update:{name:database + '/' + path, fields:fields(data)}, currentDocument:{exists:false},
    updateTransforms:[{fieldPath:'createdAt', setToServerValue:'REQUEST_TIME'}]};
}
function canSubmit(model, member) {
  requireStudio(member.role !== 'modeler' || model.assignedTo === member.uid, 'Only the assigned artist can submit.');
  requireStudio(['In Progress','Revision Requested','Under Review'].includes(model.status), 'Task is not open for submission.');
}
function submit(request, uid, path) {
  const task = readDoc(path);
  const artist = memberFor(uid);
  canSubmit(task.data, artist);
  const {fileName:original, textures, payload, note, imageUrl} = request;
  requireStudio(typeof original === 'string' && /^[^\\/\x00-\x1f]{1,120}\.(glb|fbx)$/i.test(original), 'Choose a GLB or FBX file.');
  const isFbx = /\.fbx$/i.test(original);
  requireStudio(typeof note === 'string' && note.length <= 1500 && typeof imageUrl === 'string' &&
    imageUrl.length <= 350000 && (!imageUrl || /^data:image\/(jpeg|png|webp);base64,/.test(imageUrl)), 'Invalid submission notes or screenshot.');
  requireStudio(typeof payload === 'string' && payload.length <= Math.ceil(maxGlbBytes/3)*4, 'Maximum file size is 2 MB.');
  const bytes = Utilities.base64Decode(payload);
  let stats;
  try {
    const decode = part => Utilities.newBlob(part).getDataAsString('UTF-8');
    stats = isFbx ? inspectFbx(bytes, decode) : inspectGlb(bytes, decode);
  } catch (_) {
    requireStudio(false, isFbx ? 'Invalid FBX file. Check size and format.' : 'Invalid GLB. Check size, UVs and embedded textures.');
  }
  requireStudio(request.confirmed === true && Array.isArray(textures) && textures.length === stats.textures.length &&
    textures.every(validTextureName), 'Confirm a real name for every texture.');
  checkFolder();
  const id = Utilities.getUuid();
  const folder = artistFolder(uid,artist.displayName);
  const fileName = modelName(task.data.name,artist.displayName,versions(path).length+1,isFbx ? '.fbx' : '.glb');
  const file = Drive.Files.create({
    name:fileName, parents:[folder], appProperties:{modelId:request.modelId, submission:id}
  }, Utilities.newBlob(bytes,isFbx ? 'application/octet-stream' : 'model/gltf-binary',fileName), {supportsAllDrives:true,fields:'id'});
  let commitStarted = false;
  try {
    const member = memberFor(uid);
    canSubmit(task.data, member);
    const author = {workspaceId:'studio-main', modelId:request.modelId, authorId:uid,
      authorName:member.displayName, authorRole:member.role};
    const attachment = {fileName, size:bytes.length, triangles:stats.triangles, materials:stats.materials,
      textures:textures.map(t=>t.trim()), detected:stats.textures};
    const actionLabel = task.data.status === 'Under Review' ? 'Updated submission with ' : 'Submitted ';
    const writes = [
      createDoc(path+'/updates/'+id, {...author, type:'Final Submission', progress:100, note, imageUrl, attachment}),
      createDoc(path+'/submissionFiles/'+id, {workspaceId:'studio-main', authorId:uid, folder, driveId:file.id}),
      createDoc(path+'/activity/'+id, {...author, kind:'system', message:actionLabel + fileName + ' for review.'}),
      {update:{name:database+'/'+path, fields:fields({status:'Under Review',progress:100})},
        updateMask:{fieldPaths:['status','progress']}, currentDocument:{updateTime:task.updateTime},
        updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]}
    ];
    commitStarted = true;
    const result = firestore(':commit',{writes});
    if (result.getResponseCode() !== 200) {
      commitStarted = result.getResponseCode() >= 500;
      requireStudio(false, 'Could not save review. Refresh and check task status.');
    }
    return {id};
  } catch (error) {
    // A timeout can occur after a successful commit. Never trash a potentially linked file.
    if (!commitStarted) Drive.Files.update({trashed:true},file.id,null,{supportsAllDrives:true});
    else console.warn('Check submission ' + id + ' before retrying.');
    throw error;
  }
}
function download(request, uid, path) {
  requireStudio(validId(request.id), 'Invalid submission.');
  const member = memberFor(uid);
  readDoc(path);
  const record = readDoc(path+'/submissionFiles/'+request.id).data;
  requireStudio(member.role !== 'modeler' || record.authorId === uid, 'This submission belongs to another artist.');
  checkFolder();
  const file = Drive.Files.get(record.driveId,{supportsAllDrives:true,fields:'parents,appProperties,size,trashed'});
  requireStudio(!file.trashed && validParent(file,record) && Number(file.size) <= maxGlbBytes &&
    file.appProperties.submission === request.id && file.appProperties.modelId === request.modelId, 'File moved or unavailable.');
  const res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(record.driveId) +
    '?alt=media&supportsAllDrives=true',{headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()}});
  return {payload:Utilities.base64Encode(res.getContent())};
}
function doPost(e) {
  const json = value => ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
  try {
    requireStudio(e.postData.length <= 3300000, 'Submission exceeds size limit.');
    const request = JSON.parse(e.postData.contents);
    requireStudio(validId(request.modelId) && ['submit','download'].includes(request.action), 'Invalid request.');
    const uid = identity(request.token);
    const path = 'models/' + request.modelId;
    return json(request.action === 'submit' ? submit(request, uid, path) : download(request, uid, path));
  } catch (error) {
    return json({error:error.message.startsWith('Studio: ') ? error.message.slice(8) : 'Drive request failed. Ask the studio owner to verify setup.'});
  }
}
