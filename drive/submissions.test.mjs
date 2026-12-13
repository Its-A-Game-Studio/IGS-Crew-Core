import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { inspectGlb, inspectFbx, validTextureName, maxGlbBytes } from '../src/lib/glb.js';

const file = readFileSync('public/buildings.glb');
const parse = bytes => inspectGlb(bytes, data => Buffer.from(data).toString());
const stats = parse(file);
test('GLB and signed Apps Script bytes agree on six embedded images', () => {
  assert.equal(stats.triangles, 4820);
  assert.equal(stats.materials, 6);
  assert.deepEqual(stats.textures, ['Goa_Walls','NewBalcony','HighBuildings','ChandniChwok','BoardTextures','CommonProps']);
  assert.deepEqual(parse([...new Int8Array(file)]), stats);
});
test('blocks excess bytes, truncated content, missing UV and generic names', () => {
  assert.throws(() => parse(Buffer.alloc(maxGlbBytes + 1)), /2 MB/);
  assert.throws(() => parse(file.subarray(0, 58)));
  const modified = Buffer.from(file);
  modified.write('TEXCOORD_9', modified.indexOf('TEXCOORD_0'));
  assert.throws(() => parse(modified), /UV0/);
  for (const value of ['Image.001', 'Texture_01.png', '', '   ', 'material']) assert.equal(validTextureName(value), false);
});

function setup() {
  const folder = '1LsOOBG1oa8y_XENMV7lqRGcy-fDWWi2p';
  const state = {dirs:[],active:true, role:'modeler', permissions:[], assignedTo:'artist', status:'In Progress', authorId:'artist', uploaded:0, trashed:0, result:200};
  const request = {modelId:'test', fileName:'unit.glb', textures:stats.textures, confirmed:true,
    payload:file.toString('base64'), imageUrl:'', note:'Review', id:'submission'};
  const context = {
    firebase: {projectId:'test',firestoreDatabaseId:'local'},
    Utilities: { getUuid:()=>request.id, base64Decode:v=>Buffer.from(v,'base64'), base64Encode:v=>v.toString('base64'),
      newBlob:bytes=>({ getDataAsString:()=>bytes.toString() }) },
    LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
    Drive:{Files:{
      list:()=>({files:state.dirs}),
      get:id=>id===folder?{ownedByMe:state.owner !== false,mimeType:'application/vnd.google-apps.folder',capabilities:{canAddChildren:true}}:
        id==='dir'?{parents:[folder],appProperties:{studioArtist:'artist'}}:{parents:[state.root?folder:'dir'],appProperties:{modelId:'test',submission:request.id},size:file.length},
      create:meta=>{
        if(meta.mimeType){assert.equal(meta.parents[0],folder);state.dirs.push({...meta,id:'dir',ownedByMe:true});return {id:'dir'};}
        assert.equal(meta.parents[0],'dir');state.uploaded++;state.fileName=meta.name;return {id:'file'};},
      update:()=>{state.trashed++;}
    },Permissions:{list:()=>({permissions:state.permissions})}},
    ScriptApp:{getOAuthToken:()=>''}, UrlFetchApp:{fetch:()=>({getContent:()=>file})}
  };
  runInNewContext(readFileSync('src/lib/glb.js','utf8').replace(/^export /gm,'') + '\n' +
    readFileSync('drive/Folders.gs','utf8')+'\n'+readFileSync('drive/Code.gs','utf8'),context);
  context.readDoc = path => ({updateTime:'version',data:{
    uid:'artist', role:state.role, active:state.active, inviteId:'abc', displayName:'artist',
    name:'Task', status:path.startsWith('invites/')?'accepted':state.status, acceptedBy:'artist',
    assignedTo:state.assignedTo, authorId:state.authorId, driveId:'file'
  }});
  context.firestore = (path,body) => {if(!body)return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({documents:state.history||[]})};state.writes=body.writes;return {getResponseCode:()=>state.result};};
  return {state,request,submit:()=>context.submit(request,'artist','models/test'),download:()=>context.download(request,'artist','models/test')};
}
test('new file, private record and atomic task status update',()=>{
  const {state,submit,request,download}=setup();
  submit();
  assert.equal(state.writes.length,4);
  assert.equal(state.writes[3].currentDocument.updateTime,'version');
  assert.equal(state.writes[3].update.fields.status.stringValue,'Under Review');
  assert.equal(download().payload, request.payload);
  state.authorId='other';
  assert.throws(download,/another artist/);
  state.role='manager';state.authorId='artist';assert.equal(download().payload, request.payload);
});
test('wrong assignment, paused member, missing confirmation, public folder and closed status never upload',()=>{
  const {state,submit,request}=setup();
  state.assignedTo='other';assert.throws(submit,/assigned/);
  state.assignedTo='artist';state.active=false;assert.throws(submit,/Active/);
  state.active=true;request.confirmed=false;assert.throws(submit,/Confirm/);
  request.confirmed=true;state.permissions=[{type:'anyone'}];assert.throws(submit,/Restricted/);
  state.permissions=[];state.owner=false;assert.throws(submit,/owner account/);state.owner=true;state.status='Completed';assert.throws(submit,/not open/);
  assert.equal(state.uploaded,0);
});
test('conflicting edit rolls back the newly created Drive file',()=>{
  const {state,submit}=setup();
  state.result=409;assert.throws(submit,/Refresh/);assert.equal(state.trashed,1);
});

test('Firebase identity must be verified by the configured Firestore database before privileged reads', () => {
  const firebase = {projectId:'test', firestoreDatabaseId:'studio'};
  const claims = {sub:'artist',aud:'test',iss:'https://securetoken.google.com/test',email_verified:true,exp:Math.floor(Date.now()/1000)+600};
  const token = () => 'header.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.signature';
  let responseCode = 401;
  const context = {firebase, Utilities:{base64DecodeWebSafe:s=>Buffer.from(s,'base64url'),
    newBlob:bytes=>({getDataAsString:()=>bytes.toString()})},
    UrlFetchApp:{fetch:(url,options)=>{
      assert.equal(url,'https://firestore.googleapis.com/v1/projects/test/databases/studio/documents/members/artist');
      assert.equal(options.headers.Authorization,'Bearer '+token());
      return {getResponseCode:()=>responseCode};
    }}};
  runInNewContext(readFileSync('drive/Code.gs','utf8'),context);
  assert.throws(()=>context.identity(token()),/Sign in again/);
  responseCode=200;
  assert.equal(context.identity(token()),'artist');
  claims.aud='other';
  assert.throws(()=>context.identity(token()),/Verified studio/);
  claims.aud='test';claims.email_verified=false;
  assert.throws(()=>context.identity(token()),/Verified studio/);
});
test('artist folder reuse, collisions, legacy downloads and task version numbering',()=>{
  const {state,submit,download,request}=setup();
  state.root=true;
  assert.equal(download().payload,request.payload);
  state.dirs.push({id:'other',name:'artist',appProperties:{studioArtist:'other'}});
  submit();
  assert.equal(state.dirs[1].name,'artist (2)');
  assert.equal(state.fileName,'Task - artist - V01.glb');
  state.history=[{createTime:'2026-01-01'}];
  state.status='Revision Requested';
  submit();
  assert.equal(state.dirs.length,2);
  assert.equal(state.fileName,'Task - artist - V02.glb');
  assert.equal(state.writes[0].update.fields.attachment.mapValue.fields.fileName.stringValue,state.fileName);
  state.history.push({createTime:'2026-01-02'});
  state.status='Under Review';
  submit();
  assert.equal(state.fileName,'Task - artist - V03.glb');
  assert.equal(state.writes[2].update.fields.message.stringValue,'Updated submission with Task - artist - V03.glb for review.');
  assert.equal(state.writes[3].update.fields.status.stringValue,'Under Review');
});

test('untextured GLB files can be inspected and submitted', () => {
  const carFile = readFileSync('public/CarSizeRef.glb');
  const carStats = parse(carFile);
  assert.equal(carStats.textures.length, 0);
  assert.ok(carStats.triangles > 0);
  const { state, request, submit } = setup();
  request.payload = carFile.toString('base64');
  request.textures = [];
  submit();
  assert.equal(state.uploaded, 1);
});

test('FBX binary files can be validated and submitted alongside GLB', () => {
  const fbxHeader = Buffer.concat([Buffer.from('Kaydara FBX Binary  \0', 'latin1'), Buffer.alloc(16)]);
  const fbxStats = inspectFbx(fbxHeader, data => Buffer.from(data).toString());
  assert.deepEqual(fbxStats, { triangles: 0, materials: 0, textures: [] });
  assert.throws(() => inspectFbx(Buffer.from('NOT_FBX_PADDING_BYTES_123456'), data => Buffer.from(data).toString()), /Invalid/);
  const { state, request, submit } = setup();
  request.fileName = 'unit.fbx';
  request.payload = fbxHeader.toString('base64');
  request.textures = [];
  submit();
  assert.equal(state.fileName, 'Task - artist - V01.fbx');
  assert.equal(state.uploaded, 1);
});
