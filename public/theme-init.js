// Aplica el tema guardado antes de pintar, para evitar un parpadeo claro/oscuro.
// Está en un archivo (y no en línea en index.html) para que la política de seguridad
// de contenidos (CSP, public/_headers) pueda prohibir cualquier script en línea.
(function () {
  try {
    var t = localStorage.getItem('theme');
    var dark = t === 'dark' || (t !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) document.documentElement.classList.add('dark');
  } catch (e) {
    /* localStorage no disponible: se usa el tema claro */
  }
})();
