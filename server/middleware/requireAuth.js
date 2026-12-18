const ADMIN_PATH = process.env.ADMIN_PATH || "/panel-kosecha";

/**
 * Indica si la petición trae una sesión de administrador vigente.
 * La sesión está en una cookie firmada; además de la firma se revisa la fecha de
 * expiración guardada dentro, para que una cookie copiada no sirva para siempre.
 */
function esSesionAdmin(req) {
  const s = req.session;
  return Boolean(s && s.isAdmin && typeof s.expiresAt === "number" && s.expiresAt > Date.now());
}

/**
 * Protege rutas de API: si no hay sesión de administrador activa, responde 401.
 */
function requireAuthApi(req, res, next) {
  if (esSesionAdmin(req)) {
    return next();
  }
  return res.status(401).json({ error: "No autorizado. Inicia sesión en el panel administrador." });
}

/**
 * Protege páginas HTML del panel: si no hay sesión, redirige al login del panel.
 */
function requireAuthPage(req, res, next) {
  if (esSesionAdmin(req)) {
    return next();
  }
  return res.redirect(`${ADMIN_PATH}/login`);
}

module.exports = { requireAuthApi, requireAuthPage, esSesionAdmin };
