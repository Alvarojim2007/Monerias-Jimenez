(function moduloAuth() {
  registrarVista('view-login', { publica: true });
  registrarVista('view-registro', { publica: true, onEnter: entrarRegistro });
  registrarVista('view-mi-perfil', { onEnter: entrarMiPerfil });

  // --- REGISTRO ---
  const formRegistro = $('#form-registro');
  const msgRegistro = $('#registro-mensaje');

  const leerRegistro = () => ({
    nombre: $('#reg-nombre').value.trim().replace(/\s+/g, ' '),
    email: $('#reg-email').value.trim(),
    nif: $('#reg-nif').value.trim().toUpperCase(),
    vinculacion: $('#reg-vinc').value,
    organizacion: $('#reg-org').value.trim(),
    pass: $('#reg-pass').value,
    pass2: $('#reg-pass2').value,
    rgpd: $('#reg-rgpd').checked
  });

  const REGLAS = {
    'reg-nombre': d => d.nombre.length >= 3 ? '' : 'Introduce tu nombre completo (mínimo 3 caracteres).',
    'reg-email':  d => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email) ? '' : 'Introduce un correo electrónico válido.',
    'reg-nif':    d => /^[A-Z0-9][A-Z0-9\-\/. ]{3,18}[A-Z0-9]$/.test(d.nif) ? '' : 'Introduce un NIF/ID válido (5 a 20 caracteres).',
    'reg-vinc':   d => ['UCO', 'EXTERNO'].includes(d.vinculacion) ? '' : 'Selecciona tu tipo de vinculación.',
    'reg-org':    d => d.organizacion.length >= 2 ? '' : 'Indica tu organización, departamento o empresa.',
    'reg-pass':   d => d.pass.length < 8 ? 'La contraseña debe tener al menos 8 caracteres.'
                     : d.pass.length > 72 ? 'La contraseña no puede superar los 72 caracteres.' : '',
    'reg-pass2':  d => !d.pass2 ? 'Confirma tu contraseña.' : d.pass2 !== d.pass ? 'Las contraseñas no coinciden.' : '',
    'reg-rgpd':   d => d.rgpd ? '' : 'Debes aceptar la política de privacidad para solicitar el registro.'
  };

  function marcarCampo(id, texto) {
    const err = $('#err-' + id);
    $('#' + id).setAttribute('aria-invalid', texto ? 'true' : 'false');
    err.textContent = texto;
    err.hidden = !texto;
    return Boolean(texto);
  }

  function mostrarMensajeRegistro(texto, tipo = 'error') {
    msgRegistro.textContent = texto;
    msgRegistro.className = `mensaje-form ${tipo}`;
    msgRegistro.hidden = false;
    msgRegistro.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  const ocultarMensajeRegistro = () => { msgRegistro.hidden = true; msgRegistro.textContent = ''; };

  function revalidarSiError(id) {
    if (!REGLAS[id]) return;
    const d = leerRegistro();
    if (id === 'reg-pass' && d.pass2) marcarCampo('reg-pass2', REGLAS['reg-pass2'](d));
    if ($('#' + id).getAttribute('aria-invalid') === 'true') marcarCampo(id, REGLAS[id](d));
  }

  formRegistro.addEventListener('input', e => revalidarSiError(e.target.id));
  formRegistro.addEventListener('change', e => revalidarSiError(e.target.id));
  formRegistro.addEventListener('focusout', e => {
    const id = e.target.id;
    if (REGLAS[id] && e.target.type !== 'checkbox' && e.target.value) marcarCampo(id, REGLAS[id](leerRegistro()));
  });

  const modalPriv = $('#modal-privacidad');
  $('#btn-abrir-privacidad').addEventListener('click', () => abrirDialogo(modalPriv));
  modalPriv.addEventListener('click', e => { if (e.target === modalPriv) cerrarDialogo(modalPriv); });

  function entrarRegistro() {
    if (App.user) return navigateTo('view-inicio');
    if (!$('#registro-exito').hidden) {
      $('#registro-exito').hidden = true;
      $('#registro-formulario').hidden = false;
      ocultarMensajeRegistro();
    }
  }

  function gestionarErrorRegistro(error) {
    console.error('Registro:', error);
    const m = String(error?.message || '').toLowerCase();
    const code = error?.code || '';
    if (code === 'user_already_exists' || code === 'email_exists' || m.includes('already registered')) {
      marcarCampo('reg-email', 'Ya existe una cuenta con este correo electrónico.');
      mostrarMensajeRegistro('Este correo electrónico ya está registrado.');
      $('#reg-email').focus();
    } else if (code === 'weak_password' || m.includes('password should')) {
      marcarCampo('reg-pass', 'La contraseña no cumple los requisitos de seguridad.');
      mostrarMensajeRegistro('Usa una contraseña más segura (mínimo 8 caracteres).');
      $('#reg-pass').focus();
    } else if (code === 'over_email_send_rate_limit' || error?.status === 429) {
      mostrarMensajeRegistro('Demasiados intentos. Espera unos minutos y vuelve a intentarlo.', 'aviso');
    } else if (m.includes('database error saving new user')) {
      marcarCampo('reg-nif', 'Este NIF/ID ya está asociado a otra cuenta o no es válido.');
      mostrarMensajeRegistro('No se pudo crear la solicitud: revisa que el NIF/ID no esté duplicado.');
      $('#reg-nif').focus();
    } else {
      mostrarMensajeRegistro('No se pudo enviar la solicitud: ' + (error?.message || 'error desconocido'));
    }
  }

  formRegistro.addEventListener('submit', async e => {
    e.preventDefault();
    ocultarMensajeRegistro();
    const d = leerRegistro();
    const invalidos = Object.keys(REGLAS).filter(id => marcarCampo(id, REGLAS[id](d)));
    if (invalidos.length) {
      mostrarMensajeRegistro(invalidos.length === 1 ? 'Revisa el campo marcado en rojo.' : `Revisa los ${invalidos.length} campos marcados en rojo.`);
      $('#' + invalidos[0]).focus();
      return;
    }
    if (!CONFIGURADO) return mostrarMensajeRegistro('Faltan las claves de Supabase.', 'aviso');

    const btn = $('#btn-registro');
    btn.disabled = true;
    btn.textContent = 'Enviando solicitud…';
    try {
      const { data, error } = await db.auth.signUp({
        email: d.email,
        password: d.pass,
        options: {
          data: {
            nombre: d.nombre,
            nif: d.nif,
            vinculacion: d.vinculacion,
            organizacion: d.organizacion,
            consentimiento_rgpd: d.rgpd
          }
        }
      });
      if (error) return gestionarErrorRegistro(error);
      if (Array.isArray(data.user?.identities) && data.user.identities.length === 0) {
        return gestionarErrorRegistro({ code: 'user_already_exists', message: 'User already registered' });
      }
      if (data.session) {
        await db.auth.signOut().catch(() => {});
      }

      formRegistro.reset();
      Object.keys(REGLAS).forEach(id => marcarCampo(id, ''));
      ocultarMensajeRegistro();
      $('#registro-exito-correo').hidden = !!data.session;
      $('#registro-formulario').hidden = true;
      $('#registro-exito').hidden = false;
      $('#registro-exito-titulo').focus();
      window.scrollTo(0, 0);
    } catch (err) {
      gestionarErrorRegistro(err);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Solicitar registro';
    }
  });

  // --- LOGIN Y LOGOUT ---
  const msgLogin = $('#login-mensaje');
  function mostrarMensajeLogin(texto, tipo = 'error') {
    msgLogin.textContent = texto;
    msgLogin.className = `mensaje-form ${tipo}`;
    msgLogin.hidden = false;
  }
  const ocultarMensajeLogin = () => { msgLogin.hidden = true; msgLogin.textContent = ''; };
  $('#form-login').addEventListener('input', ocultarMensajeLogin);

  $('#form-login').addEventListener('submit', async e => {
    e.preventDefault();
    ocultarMensajeLogin();
    const email = $('#login-email').value.trim();
    const password = $('#login-pass').value;
    if (!email || !password) return mostrarMensajeLogin('Introduce tu correo electrónico y tu contraseña.');
    if (!CONFIGURADO) return mostrarMensajeLogin('Faltan las claves de Supabase.', 'aviso');

    const btn = $('#btn-login');
    btn.disabled = true;
    btn.textContent = 'Entrando…';
    try {
      const { error } = await db.auth.signInWithPassword({ email, password });
      if (error) {
        const m = String(error.message || '').toLowerCase();
        if (error.code === 'invalid_credentials' || m.includes('invalid login credentials')) {
          mostrarMensajeLogin('Correo electrónico o contraseña incorrectos.');
        } else if (error.code === 'email_not_confirmed' || m.includes('email not confirmed')) {
          mostrarMensajeLogin('Debes confirmar tu correo electrónico antes de iniciar sesión.', 'aviso');
        } else {
          mostrarMensajeLogin('No se pudo iniciar sesión: ' + (error.message || 'error desconocido'));
        }
        $('#login-pass').value = '';
        $('#login-pass').focus();
        return;
      }
      e.target.reset();
    } catch (err) {
      mostrarMensajeLogin('Error de conexión. Inténtalo de nuevo.', 'aviso');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Iniciar sesión';
    }
  });

  $('#btn-logout').addEventListener('click', async () => {
    const btn = $('#btn-logout');
    btn.disabled = true;
    App.simulacion = null;
    try {
      await db.auth.signOut();
    } catch (err) {
      console.warn('Error en signOut:', err);
    }
    ocultarMensajeLogin();
    await aplicarSesion(null);
    mostrarAlerta('Has cerrado sesión.', 'exito', 3000);
    btn.disabled = false;
  });

  // --- MI PERFIL Y PORTABILIDAD RGPD ---
  let descargando = false;
  const mostrarMensajeMp = (t, tipo = 'error') => {
    const m = $('#mp-mensaje');
    m.textContent = t;
    m.className = 'mensaje-form ' + tipo;
    m.hidden = false;
  };
  const fechaIso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  async function leerMiPerfil() {
    const { data, error } = await db.from('perfiles').select('*').eq('id', App.user.id).single();
    if (error) throw error;
    return data;
  }

  async function entrarMiPerfil() {
    if (!App.user) return;
    $('#mp-titulo').focus();
    $('#mp-mensaje').hidden = true;
    $('#mp-estado-descarga').textContent = '';
    $('#mp-cargando').hidden = false;
    $('#mp-datos').innerHTML = '';
    try {
      const p = await leerMiPerfil();
      const consentimiento = p.consentimiento_rgpd ? 'Otorgado' : '<span class="rgpd-no">No consta</span>';
      const filas = [
        ['Nombre', esc(p.nombre)],
        ['Correo electrónico', esc(p.email)],
        ['NIF', esc(p.nif)],
        ['Vinculación', esc(p.vinculacion)],
        ['Organización', esc(p.organizacion)],
        ['Rol real', esc(ETIQUETA_ROL[p.rol] || p.rol)],
        ['Estado de la cuenta', esc(p.estado_cuenta)],
        ['Fecha de alta', esc(formatearFecha(p.created_at))],
        ['Consentimiento RGPD', consentimiento]
      ];
      $('#mp-datos').innerHTML = filas.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v || '—'}</dd>`).join('');
    } catch (err) {
      mostrarMensajeMp('No se pudieron cargar tus datos: ' + (err?.message || 'error desconocido'));
    } finally {
      $('#mp-cargando').hidden = true;
    }
  }

  async function leerTodo(construir) {
    const TAM = 1000;
    const filas = [];
    for (let p = 0; p < 100; p++) {
      const { data, error } = await construir().range(p * TAM, p * TAM + TAM - 1);
      if (error) throw error;
      filas.push(...(data || []));
      if ((data || []).length < TAM) break;
    }
    return filas;
  }

  $('#btn-descargar-datos').addEventListener('click', async () => {
    if (!App.user || descargando) return;
    descargando = true;
    const btn = $('#btn-descargar-datos');
    const estado = $('#mp-estado-descarga');
    btn.disabled = true;
    estado.textContent = 'Recopilando tus datos…';
    $('#mp-mensaje').hidden = true;

    try {
      const uid = App.user.id;
      const [perfil, reservas, incidencias] = await Promise.all([
        leerMiPerfil(),
        leerTodo(() => db.from('reservas').select('*, equipos(codigo, nombre)').eq('usuario_id', uid).order('fecha_inicio', { ascending: false })),
        leerTodo(() => db.from('incidencias').select('*, equipos(codigo, nombre)').eq('reportador_id', uid).order('created_at', { ascending: false }))
      ]);

      const ahora = new Date();
      const paquete = {
        metadatos: {
          formato: 'CICT-portabilidad-datos',
          version: 1,
          generado_el: ahora.toISOString(),
          fundamento: 'Art. 15 y 20 RGPD (derecho de acceso y portabilidad)',
          responsable_del_tratamiento: 'CICT - Universidad de Córdoba (UCO)',
          usuario_id: uid
        },
        perfil,
        reservas,
        partes_incidencia: incidencias,
        resumen: { reservas: reservas.length, partes_incidencia: incidencias.length }
      };

      const blob = new Blob([JSON.stringify(paquete, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mis_datos_cict_${fechaIso(ahora)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      // Si existe la RPC de auditoría en servidor, la invocamos sin exponer INSERT directo en cliente
      Promise.resolve(db.rpc('registrar_exportacion_rgpd', {
        p_reservas: reservas.length,
        p_incidencias: incidencias.length
      })).catch(() => {});

      estado.textContent = `Descarga completada: perfil, ${reservas.length} ${plural(reservas.length, 'reserva', 'reservas')} y ${incidencias.length} ${plural(incidencias.length, 'incidencia', 'incidencias')}.`;
      mostrarAlerta('Copia de tus datos descargada.', 'exito', 3500);
    } catch (err) {
      estado.textContent = '';
      mostrarMensajeMp('No se pudo generar la copia de tus datos: ' + (err?.message || 'error desconocido'));
    } finally {
      descargando = false;
      btn.disabled = false;
    }
  });

  App.hooksLogout.push(() => {
    $('#mp-datos').innerHTML = '';
    $('#mp-estado-descarga').textContent = '';
  });
})();
