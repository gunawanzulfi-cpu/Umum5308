(function (global) {
  'use strict';
  const label = {photo:'Foto profil',signature:'Tanda tangan'};
  const safeImage = value => /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(value || '') ? value : null;
  function endpoint() { return global.PORTAL_CONFIG?.appApis?.PERJADIN; }
  function session() { return global.PortalSession?.current(); }
  function request(action,kind,fields={}) {
    if (!endpoint() || !session()) return Promise.reject(new Error('Profil Portal belum tersedia pada sesi ini.'));
    return global.PortalSession.callApp(endpoint(),action,{kind,...fields});
  }
  function node(tag,text) {
    const element=document.createElement(tag);
    if (text) element.textContent=text;
    return element;
  }
  function picture(source,kind,size) {
    const img=node('img');
    img.dataset.portalProfileImage='';
    img.src=source;
    img.alt=label[kind];
    img.width=size;
    img.height=size;
    img.style.objectFit=kind === 'photo' ? 'cover' : 'contain';
    if (kind === 'photo') img.style.borderRadius='50%';
    return img;
  }
  async function get(kind) {
    const profile=await request('profile.get',kind);
    return {enabled:profile.enabled === true, source:safeImage(profile[kind])};
  }
  async function avatar(target) {
    if (!target || !endpoint() || !session()) return;
    const owner=session().profile?.username;
    if (target.dataset.portalProfileOwner !== owner) {
      target.querySelector('[data-portal-profile-image]')?.remove();
      target.dataset.portalProfileOwner=owner;
    }
    try {
      const {source}=await get('photo');
      if (!target.isConnected || !session() || session().profile?.username !== owner) return;
      if (source) target.replaceChildren(picture(source,'photo',28));
    } catch (_) { /* Account initials remain visible. */ }
  }
  function fileData(file) {
    if (!file || !['image/jpeg','image/png'].includes(file.type) || file.size>1024*1024) {
      return Promise.reject(new Error('Pilih gambar JPG/PNG paling banyak 1 MiB.'));
    }
    return new Promise((resolve,reject) => {
      const reader=new FileReader();
      reader.onload=() => resolve(reader.result);
      reader.onerror=() => reject(new Error('Gambar tidak dapat dibaca.'));
      reader.readAsDataURL(file);
    });
  }
  function open() {
    if (document.querySelector('[data-portal-profile-dialog]') || !session()) return;
    const dialog=node('dialog');
    const owner=session().profile?.username;
    const active=() => dialog.open && session()?.profile?.username === owner;
    dialog.setAttribute('data-portal-profile-dialog','');
    dialog.setAttribute('aria-label','Profil Portal');
    Object.assign(dialog.style,{width:'min(480px, 92vw)',maxHeight:'85vh',overflow:'auto',padding:'20px'});
    const close=node('button','Tutup');
    close.type='button';
    close.addEventListener('click',() => dialog.close());
    dialog.addEventListener('close',() => dialog.remove(),{once:true});
    dialog.append(node('h2','Profil Portal'),close);
    for (const kind of ['photo','signature']) {
      const section=node('section');
      const feedback=node('p');
      feedback.setAttribute('role','status');
      const preview=node('div');
      const load=node('button',kind === 'photo' ? 'Lihat foto profil' : 'Lihat tanda tangan saya');
      load.type='button';
      const form=node('form');
      const field=node('label','Pilih gambar JPG/PNG ');
      const input=node('input');
      input.type='file'; input.accept='image/png,image/jpeg'; input.required=true;
      field.append(input);
      const save=node('button','Simpan '+label[kind].toLowerCase());
      save.type='submit';
      form.append(field,save);
      function show(source) {
        preview.replaceChildren(source ? picture(source,kind,96) : node('p','Belum tersedia.'));
      }
      load.addEventListener('click',async () => {
        load.disabled=true;
        try {
          const result=await get(kind);
          if (!active()) return;
          if (!result.enabled) throw new Error('Penyimpanan profil Portal belum diaktifkan.');
          show(result.source); feedback.textContent='';
        } catch (error) { feedback.textContent=error.message; }
        finally { load.disabled=false; }
      });
      form.addEventListener('submit',async event => {
        event.preventDefault(); save.disabled=true;
        try {
          const dataUrl=await fileData(input.files[0]);
          if (!active()) return;
          const result=await request('profile.update',kind,{dataUrl});
          if (!active()) return;
          input.value=''; show(safeImage(result[kind])); feedback.textContent='Tersimpan di Profil Portal.';
          if (kind === 'photo') document.querySelectorAll('[data-portal-profile-avatar]').forEach(avatar);
        } catch (error) { feedback.textContent=error.message; }
        finally { save.disabled=false; }
      });
      section.append(node('h3',label[kind]),load,preview,form,feedback);
      dialog.append(section);
    }
    document.body.append(dialog);
    dialog.showModal();
  }
  function mount(container,avatarTarget) {
    if (!container || !endpoint() || !session() || session().mustChangePassword) return;
    if (avatarTarget) { avatarTarget.setAttribute('data-portal-profile-avatar',''); avatar(avatarTarget); }
    if (container.querySelector('[data-portal-profile-button]')) return;
    const button=node('button','Profil Portal');
    button.type='button'; button.setAttribute('data-portal-profile-button','');
    button.className='button';
    button.addEventListener('click',open);
    container.append(button);
  }
  global.PortalProfileMedia=Object.freeze({mount,get,open,avatar});
})(window);
