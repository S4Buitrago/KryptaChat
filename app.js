// KryptaChat v1 — PWA + Firebase (Auth + Firestore + Storage)
import { app, auth, db, storage } from './firebase-config.js';
import {
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, updateProfile, signOut
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {
  getFirestore, collection, addDoc, doc, getDoc, setDoc, updateDoc, serverTimestamp,
  query, orderBy, limit, startAfter, getDocs, increment
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import {
  ref, uploadBytes, getDownloadURL
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js';
import { enableIndexedDbPersistence } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

enableIndexedDbPersistence(db).catch(()=>{});

// UI refs
const btnLogin = document.getElementById('btnLogin');
const btnLogout = document.getElementById('btnLogout');
const btnProfile = document.getElementById('btnProfile');
const authDlg = document.getElementById('authDlg');
const profileDlg = document.getElementById('profileDlg');
const closeAuth = document.getElementById('closeAuth');
const closeProfile = document.getElementById('closeProfile');

const postForm = document.getElementById('postForm');
const compose = document.getElementById('compose');
const feedEl = document.getElementById('feed');
const loadMoreBtn = document.getElementById('loadMore');

const emailEl = document.getElementById('email');
const passEl = document.getElementById('password');
const displayNameEl = document.getElementById('displayName');
const doLogin = document.getElementById('doLogin');
const doSignup = document.getElementById('doSignup');

const meInfo = document.getElementById('meInfo');
const avatarForm = document.getElementById('avatarForm');
const avatarFile = document.getElementById('avatarFile');

btnLogin.onclick = () => authDlg.showModal();
closeAuth.onclick = () => authDlg.close();
btnProfile.onclick = () => profileDlg.showModal();
closeProfile.onclick = () => profileDlg.close();

doLogin.onclick = async () => {
  try {
    await signInWithEmailAndPassword(auth, emailEl.value, passEl.value);
    authDlg.close();
  } catch (e) { alert('Error: ' + e.message); }
};

doSignup.onclick = async () => {
  try {
    const cred = await createUserWithEmailAndPassword(auth, emailEl.value, passEl.value);
    const name = displayNameEl.value || emailEl.value.split('@')[0];
    await updateProfile(cred.user, { displayName: name });
    await setDoc(doc(db, 'users', cred.user.uid), {
      uid: cred.user.uid, displayName: name, photoURL: '', createdAt: serverTimestamp()
    });
    authDlg.close();
  } catch (e) { alert('Error: ' + e.message); }
};

btnLogout.onclick = () => signOut(auth);

let currentUser = null;
onAuthStateChanged(auth, async (user) => {
  currentUser = user;
  btnLogin.hidden = !!user;
  btnLogout.hidden = !user;
  btnProfile.hidden = !user;
  compose.hidden = !user;
  renderMe(user);
});

async function renderMe(user){
  if(!user){ meInfo.innerHTML = '<p>No has iniciado sesión.</p>'; return; }
  const snap = await getDoc(doc(db, 'users', user.uid));
  const u = snap.exists() ? snap.data() : { displayName: user.displayName, photoURL: user.photoURL };
  meInfo.innerHTML = \`
    <div class="row">
      <img src="\${u.photoURL || 'icons/icon-192.png'}" style="width:64px;height:64px;border-radius:50%">
      <div>
        <div><b>\${u.displayName || '(Sin nombre)'}</b></div>
        <div class="meta">\${user.email}</div>
      </div>
    </div>\`;
}

// Avatar
avatarForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if(!currentUser || !avatarFile.files[0]) return;
  const file = avatarFile.files[0];
  const path = `avatars/${currentUser.uid}.jpg`;
  const r = ref(storage, path);
  await uploadBytes(r, file);
  const url = await getDownloadURL(r);
  await updateProfile(currentUser, { photoURL: url });
  await setDoc(doc(db, 'users', currentUser.uid), { photoURL: url }, { merge: true });
  renderMe(currentUser);
  alert('Foto actualizada');
});

// Posts
postForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if(!currentUser) return alert('Inicia sesión');
  const text = document.getElementById('postText').value.trim();
  const file = document.getElementById('postImage').files[0];
  let imageUrl = '';
  if(file){
    const p = `posts/${currentUser.uid}/${Date.now()}_${file.name}`;
    const r = ref(storage, p);
    await uploadBytes(r, file);
    imageUrl = await getDownloadURL(r);
  }
  await addDoc(collection(db, 'posts'), {
    uid: currentUser.uid,
    authorName: currentUser.displayName || currentUser.email,
    authorPhoto: currentUser.photoURL || '',
    text, imageUrl,
    createdAt: serverTimestamp(),
    likesCount: 0, commentsCount: 0
  });
  postForm.reset();
});

let lastDoc = null;
function loadFeed(){
  const q = lastDoc
    ? query(collection(db,'posts'), orderBy('createdAt','desc'), startAfter(lastDoc), limit(10))
    : query(collection(db,'posts'), orderBy('createdAt','desc'), limit(10));
  getDocs(q).then(snap => {
    if(snap.docs.length) lastDoc = snap.docs[snap.docs.length - 1];
    snap.forEach(docSnap => renderPost(docSnap.id, docSnap.data()));
  });
}
loadFeed();
document.getElementById('loadMore').onclick = () => loadFeed();

function renderPost(id, p){
  const li = document.createElement('li');
  li.className = 'post';
  li.id = `post-${id}`;
  const avatar = p.authorPhoto || 'icons/icon-192.png';
  const when = p.createdAt?.toDate ? p.createdAt.toDate().toLocaleString() : '...';
  li.innerHTML = \`
    <div class="meta">
      <img src="\${avatar}" alt="avatar">
      <div><b>\${p.authorName||'Usuario'}</b><div class="meta">\${when}</div></div>
    </div>
    <div class="text">\${escapeHtml(p.text)}</div>
    \${p.imageUrl ? `<img class="media" src="${p.imageUrl}" alt="post">` : ''}
    <div class="actionsBar">
      <button class="ghost" data-like>❤️ \${p.likesCount||0}</button>
      <button class="ghost" data-comment>💬 \${p.commentsCount||0}</button>
    </div>
    <div class="commentBox" hidden>
      <form class="row" data-cform>
        <input placeholder="Escribe un comentario" maxlength="300">
        <button type="submit">Enviar</button>
      </form>
      <div data-clist></div>
    </div>
  \`;
  li.querySelector('[data-like]').onclick = () => toggleLike(id);
  const cBox = li.querySelector('.commentBox');
  li.querySelector('[data-comment]').onclick = () => {
    cBox.hidden = !cBox.hidden;
    if(!cBox.hidden) loadComments(id, cBox.querySelector('[data-clist]'));
  }
  li.querySelector('[data-cform]').addEventListener('submit', (e)=>{
    e.preventDefault();
    const input = e.target.querySelector('input');
    addComment(id, input.value.trim()); input.value='';
  });
  feedEl.appendChild(li);
}

function escapeHtml(s){return s.replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}

async function toggleLike(postId){
  if(!currentUser) return alert('Inicia sesión');
  const postRef = doc(db,'posts',postId);
  const snap = await getDoc(postRef);
  if(!snap.exists()) return;
  const p = snap.data();
  const meLiked = (p._lastLikedBy === currentUser.uid); // simplificado para MVP
  await updateDoc(postRef, { likesCount: increment(meLiked?-1:1), _lastLikedBy: meLiked?null:currentUser.uid });
}

async function addComment(postId, text){
  if(!currentUser || !text) return;
  await addDoc(collection(db, 'posts', postId, 'comments'), {
    uid: currentUser.uid,
    authorName: currentUser.displayName || currentUser.email,
    text, createdAt: serverTimestamp()
  });
  await updateDoc(doc(db,'posts',postId), { commentsCount: increment(1) });
}

async function loadComments(postId, container){
  container.innerHTML = '<div class="meta">Cargando…</div>';
  const q = query(collection(db,'posts',postId,'comments'), orderBy('createdAt','desc'), limit(20));
  const snap = await getDocs(q);
  container.innerHTML = '';
  snap.forEach(c => {
    const d = c.data();
    const when = d.createdAt?.toDate ? d.createdAt.toDate().toLocaleString() : '';
    const el = document.createElement('div');
    el.className = 'comment';
    el.textContent = `${d.authorName||'Usuario'}: ${d.text} ${when?(' · '+when):''}`;
    container.appendChild(el);
  });
}
