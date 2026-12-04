/* ==========================================================================
   Carrito de compras
   - Botón "Agregar" en cada producto y selector de opción/cantidad en el modal.
   - Vista del carrito: listado, edición de cantidades, eliminación y total.
   - Persistencia en el navegador (localStorage), sincronizada entre pestañas.
   - Formulario de datos del cliente y envío del pedido por WhatsApp.
   Depende de el(), clp() y trustedHtml() definidos en catalog.js.
   ========================================================================== */

const Carrito = (() => {
  const STORAGE_KEY = "kosecha.carrito.v1";
  const CLIENTE_KEY = "kosecha.cliente.v1";
  const MAX_QTY = 99;

  const ICON_CART =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.6 12.2a2 2 0 0 0 2 1.6h7.9a2 2 0 0 0 2-1.5L21 8H6"/></svg>';
  const ICON_TRASH =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>';
  const ICON_BACK =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>';
  const ICON_WHATSAPP =
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.6.3-.2.2-.8.8-.8 1.9s.8 2.2.9 2.4c.1.2 1.6 2.5 4 3.5 1.5.6 2 .7 2.8.6.4-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>';

  let items = leerCarrito();
  let negocio = { businessName: "Kosecha", whatsapp: "" };
  let catalogoListo = false;

  /* ------------------------------ Utilidades ------------------------------ */

  function precioValido(valor) {
    const n = Number(valor);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  }

  function claveItem(productId, variant, priceType) {
    return `${productId}::${variant}::${priceType}`;
  }

  function etiquetaTipo(priceType) {
    return priceType === "mayorista" ? "Mayorista" : "Detalle";
  }

  // Todas las combinaciones comprables de un producto: (variante base o con nombre) x (detalle / mayorista).
  function opcionesDeProducto(product) {
    const opciones = [];
    const agregar = (variant, fuente) => {
      const detalle = precioValido(fuente.price);
      const mayorista = precioValido(fuente.wholesalePrice);
      if (detalle) opciones.push({ variant, priceType: "detalle", unitPrice: detalle });
      if (mayorista) opciones.push({ variant, priceType: "mayorista", unitPrice: mayorista });
    };
    agregar("", product);
    (product.variants || []).forEach((v) => agregar((v.label || "").trim(), v));
    return opciones;
  }

  function textoOpcion(opcion) {
    const partes = [];
    if (opcion.variant) partes.push(opcion.variant);
    partes.push(etiquetaTipo(opcion.priceType));
    return partes.join(" · ");
  }

  function clampQty(n) {
    const q = Math.floor(Number(n) || 0);
    return Math.min(MAX_QTY, Math.max(0, q));
  }

  /* ------------------------------ Persistencia ------------------------------ */

  function leerCarrito() {
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      if (!Array.isArray(data)) return [];
      return data
        .filter((i) => i && typeof i.productId === "string" && typeof i.name === "string")
        .map((i) => ({
          key: claveItem(i.productId, i.variant || "", i.priceType === "mayorista" ? "mayorista" : "detalle"),
          productId: i.productId,
          name: String(i.name).slice(0, 200),
          weight: typeof i.weight === "string" ? i.weight.slice(0, 60) : "",
          variant: typeof i.variant === "string" ? i.variant.slice(0, 120) : "",
          priceType: i.priceType === "mayorista" ? "mayorista" : "detalle",
          unitPrice: precioValido(i.unitPrice),
          qty: clampQty(i.qty),
        }))
        .filter((i) => i.qty > 0 && i.unitPrice > 0);
    } catch {
      return [];
    }
  }

  function guardarCarrito() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      /* almacenamiento no disponible (modo privado, cuota llena): el carrito sigue en memoria */
    }
  }

  function leerCliente() {
    try {
      const data = JSON.parse(localStorage.getItem(CLIENTE_KEY) || "{}");
      return data && typeof data === "object" ? data : {};
    } catch {
      return {};
    }
  }

  function guardarCliente(datos) {
    try {
      localStorage.setItem(CLIENTE_KEY, JSON.stringify(datos));
    } catch {
      /* sin almacenamiento */
    }
  }

  /* ------------------------------ Operaciones ------------------------------ */

  function totalUnidades() {
    return items.reduce((acc, i) => acc + i.qty, 0);
  }

  function totalPrecio() {
    return items.reduce((acc, i) => acc + i.qty * i.unitPrice, 0);
  }

  function agregar(product, opcion, qty = 1) {
    const key = claveItem(product.id, opcion.variant, opcion.priceType);
    const existente = items.find((i) => i.key === key);
    if (existente) {
      existente.qty = clampQty(existente.qty + qty);
    } else {
      items.push({
        key,
        productId: product.id,
        name: product.name,
        weight: product.weight || "",
        variant: opcion.variant,
        priceType: opcion.priceType,
        unitPrice: opcion.unitPrice,
        qty: clampQty(qty),
      });
    }
    cambio();
  }

  function eliminar(key) {
    items = items.filter((i) => i.key !== key);
    cambio();
  }

  function vaciar() {
    items = [];
    cambio();
  }

  function cambio() {
    guardarCarrito();
    pintarBoton();
    if (!drawer.overlay.hidden) pintarDrawer();
  }

  // Ajusta el carrito guardado al catálogo vigente: actualiza nombres y precios, y quita lo que ya no existe.
  function sincronizar(catalogo) {
    negocio = {
      businessName: catalogo.businessName || "Kosecha",
      whatsapp: catalogo.whatsapp || "",
    };
    catalogoListo = true;

    const productos = new Map();
    (catalogo.sections || []).forEach((s) => (s.products || []).forEach((p) => productos.set(p.id, p)));

    const antes = items.length;
    items = items.filter((item) => {
      const product = productos.get(item.productId);
      if (!product) return false;
      const opcion = opcionesDeProducto(product).find(
        (o) => o.variant === item.variant && o.priceType === item.priceType
      );
      if (!opcion) return false;
      item.name = product.name;
      item.weight = product.weight || "";
      item.unitPrice = opcion.unitPrice;
      return true;
    });
    if (items.length !== antes) {
      mostrarAviso("Algunos productos de tu carrito ya no están disponibles y se quitaron.");
    }
    guardarCarrito();
    pintarBoton();
  }

  /* ------------------------------ Mensaje de WhatsApp ------------------------------ */

  function normalizarWhatsapp(numero) {
    let digitos = String(numero || "").replace(/\D/g, "");
    if (digitos.length === 9 && digitos.startsWith("9")) digitos = "56" + digitos; // celular chileno sin código de país
    return digitos.length >= 10 && digitos.length <= 15 ? digitos : "";
  }

  function armarMensaje(cliente) {
    const lineas = [];
    lineas.push(`Hola ${negocio.businessName}, quiero hacer el siguiente pedido:`);
    lineas.push("");
    items.forEach((i) => {
      const nombre = i.weight ? `${i.name} (${i.weight})` : i.name;
      const detalle = [i.variant, etiquetaTipo(i.priceType)].filter(Boolean).join(" · ");
      lineas.push(`- ${i.qty} x ${nombre} · ${detalle} · ${clp(i.qty * i.unitPrice)}`);
    });
    lineas.push("");
    lineas.push(`*Total: ${clp(totalPrecio())}*`);
    lineas.push("");
    lineas.push("*Mis datos*");
    lineas.push(`Nombre: ${cliente.nombre}`);
    lineas.push(`Teléfono: ${cliente.telefono}`);
    if (cliente.entrega === "despacho") {
      lineas.push("Entrega: Despacho a domicilio");
      lineas.push(`Dirección: ${[cliente.direccion, cliente.comuna].filter(Boolean).join(", ")}`);
    } else {
      lineas.push("Entrega: Retiro en tienda");
    }
    if (cliente.comentarios) lineas.push(`Comentarios: ${cliente.comentarios}`);
    return lineas.join("\n");
  }

  function urlWhatsapp(cliente) {
    const numero = normalizarWhatsapp(negocio.whatsapp);
    if (!numero) return "";
    return `https://wa.me/${numero}?text=${encodeURIComponent(armarMensaje(cliente))}`;
  }

  /* ------------------------------ Botón flotante del carrito ------------------------------ */

  const botonCarrito = el("button", {
    type: "button",
    class: "cart-fab",
    "aria-label": "Abrir carrito",
    "aria-haspopup": "dialog",
  });
  const fabIcon = el("span", { class: "cart-fab__icon" }, trustedHtml(ICON_CART));
  const fabBadge = el("span", { class: "cart-fab__badge" }, "0");
  const fabTotal = el("span", { class: "cart-fab__total" }, "");
  fabIcon.appendChild(fabBadge);
  botonCarrito.appendChild(fabIcon);
  botonCarrito.appendChild(fabTotal);
  botonCarrito.addEventListener("click", () => abrir());
  document.body.appendChild(botonCarrito);

  function pintarBoton() {
    const unidades = totalUnidades();
    fabBadge.textContent = String(unidades);
    fabBadge.hidden = unidades === 0;
    fabTotal.textContent = unidades > 0 ? clp(totalPrecio()) : "Carrito";
    botonCarrito.classList.toggle("cart-fab--filled", unidades > 0);
    botonCarrito.setAttribute(
      "aria-label",
      unidades > 0 ? `Abrir carrito: ${unidades} producto${unidades > 1 ? "s" : ""}, ${clp(totalPrecio())}` : "Abrir carrito (vacío)"
    );
  }

  function animarBoton() {
    botonCarrito.classList.remove("cart-fab--bump");
    void botonCarrito.offsetWidth; // reinicia la animación
    botonCarrito.classList.add("cart-fab--bump");
  }

  /* ------------------------------ Aviso (toast) ------------------------------ */

  const aviso = el("div", { class: "cart-toast", role: "status", "aria-live": "polite" });
  const avisoTexto = el("span", { class: "cart-toast__text" });
  const avisoAccion = el("button", { type: "button", class: "cart-toast__action" }, "Ver carrito");
  aviso.appendChild(avisoTexto);
  aviso.appendChild(avisoAccion);
  aviso.hidden = true;
  document.body.appendChild(aviso);
  let avisoTimer = null;

  avisoAccion.addEventListener("click", () => {
    aviso.hidden = true;
    abrir();
  });

  function mostrarAviso(texto, conAccion = false) {
    avisoTexto.textContent = texto;
    avisoAccion.hidden = !conAccion;
    aviso.hidden = false;
    aviso.classList.remove("open");
    requestAnimationFrame(() => aviso.classList.add("open"));
    clearTimeout(avisoTimer);
    avisoTimer = setTimeout(() => {
      aviso.classList.remove("open");
      setTimeout(() => (aviso.hidden = true), 200);
    }, 3200);
  }

  function confirmarAgregado(product, qty) {
    animarBoton();
    mostrarAviso(`${qty > 1 ? qty + " x " : ""}${product.name} agregado al carrito`, true);
  }

  /* ------------------------------ Selector de cantidad ------------------------------ */

  function crearStepper(valorInicial, onChange, { min = 1, etiqueta = "Cantidad" } = {}) {
    const wrap = el("div", { class: "qty-stepper", role: "group", "aria-label": etiqueta });
    const menos = el("button", { type: "button", class: "qty-stepper__btn", "aria-label": "Quitar uno" }, "−");
    const input = el("input", {
      type: "number",
      class: "qty-stepper__input",
      inputmode: "numeric",
      min: String(min),
      max: String(MAX_QTY),
      "aria-label": etiqueta,
    });
    const mas = el("button", { type: "button", class: "qty-stepper__btn", "aria-label": "Agregar uno" }, "+");
    input.value = String(valorInicial);

    function fijar(n) {
      const q = Math.max(min, clampQty(n));
      input.value = String(q);
      menos.disabled = q <= Math.max(min, 1) && min > 0;
      mas.disabled = q >= MAX_QTY;
      onChange(q);
    }
    menos.addEventListener("click", () => fijar(Number(input.value) - 1));
    mas.addEventListener("click", () => fijar(Number(input.value) + 1));
    input.addEventListener("change", () => fijar(input.value));
    menos.disabled = valorInicial <= Math.max(min, 1) && min > 0;
    mas.disabled = valorInicial >= MAX_QTY;

    wrap.appendChild(menos);
    wrap.appendChild(input);
    wrap.appendChild(mas);
    return wrap;
  }

  /* ------------------------------ Integración con el catálogo ------------------------------ */

  // Botón de la tarjeta: agrega directo si hay una sola opción; si hay varias, abre el modal para elegir.
  function crearBotonTarjeta(product, abrirModal) {
    const opciones = opcionesDeProducto(product);
    if (opciones.length === 0) return null;
    const varias = opciones.length > 1;
    const btn = el(
      "button",
      { type: "button", class: "add-to-cart" },
      varias ? "Elegir y agregar" : "Agregar al carrito"
    );
    btn.setAttribute("aria-label", `${varias ? "Elegir opción y agregar" : "Agregar"} ${product.name} al carrito`);
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (varias) {
        abrirModal(product);
        return;
      }
      agregar(product, opciones[0], 1);
      confirmarAgregado(product, 1);
      btn.classList.add("add-to-cart--done");
      btn.textContent = "✓ Agregado";
      setTimeout(() => {
        btn.classList.remove("add-to-cart--done");
        btn.textContent = "Agregar al carrito";
      }, 1400);
    });
    btn.addEventListener("keydown", (e) => e.stopPropagation());
    return btn;
  }

  // Bloque del modal de producto: opción (variante / detalle / mayorista), cantidad y botón agregar.
  function crearSeccionModal(product, alAgregar) {
    const opciones = opcionesDeProducto(product);
    if (opciones.length === 0) return null;

    const box = el("div", { class: "modal-add" });
    let seleccion = opciones[0];
    let cantidad = 1;

    if (opciones.length > 1) {
      const idSelect = `opt-${product.id}`;
      box.appendChild(el("label", { class: "modal-add__label", for: idSelect }, "Opción"));
      const select = el("select", { class: "modal-add__select", id: idSelect });
      opciones.forEach((o, idx) => {
        select.appendChild(el("option", { value: String(idx) }, `${textoOpcion(o)} · ${clp(o.unitPrice)}`));
      });
      select.addEventListener("change", () => {
        seleccion = opciones[Number(select.value)] || opciones[0];
        actualizarBoton();
      });
      box.appendChild(select);
    }

    const fila = el("div", { class: "modal-add__row" });
    fila.appendChild(
      crearStepper(1, (q) => {
        cantidad = q;
        actualizarBoton();
      })
    );
    const btn = el("button", { type: "button", class: "modal-add__btn" });
    fila.appendChild(btn);
    box.appendChild(fila);

    function actualizarBoton() {
      btn.textContent = `Agregar · ${clp(seleccion.unitPrice * cantidad)}`;
    }
    actualizarBoton();

    btn.addEventListener("click", () => {
      agregar(product, seleccion, cantidad);
      confirmarAgregado(product, cantidad);
      if (alAgregar) alAgregar();
    });

    return box;
  }

  /* ------------------------------ Vista del carrito (panel) ------------------------------ */

  function crearDrawer() {
    const overlay = el("div", { class: "cart-overlay" });
    overlay.hidden = true;
    const panel = el("aside", {
      class: "cart-panel",
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": "cart-title",
    });
    const header = el("div", { class: "cart-panel__header" });
    const back = el("button", { type: "button", class: "cart-panel__back", "aria-label": "Volver al carrito" }, trustedHtml(ICON_BACK));
    const title = el("h2", { class: "cart-panel__title", id: "cart-title" }, "Tu pedido");
    const close = el("button", { type: "button", class: "cart-panel__close", "aria-label": "Cerrar carrito" }, "×");
    header.appendChild(back);
    header.appendChild(title);
    header.appendChild(close);
    const body = el("div", { class: "cart-panel__body" });
    const footer = el("div", { class: "cart-panel__footer" });
    panel.appendChild(header);
    panel.appendChild(body);
    panel.appendChild(footer);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);

    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) cerrar();
    });
    close.addEventListener("click", cerrar);
    back.addEventListener("click", () => {
      paso = "carrito";
      pintarDrawer();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !overlay.hidden) cerrar();
    });

    return { overlay, panel, back, title, close, body, footer };
  }

  const drawer = crearDrawer();
  let paso = "carrito"; // carrito | datos | enviado
  let ultimaUrl = "";
  let focoPrevio = null;

  function abrir() {
    focoPrevio = document.activeElement;
    if (paso === "enviado") paso = "carrito";
    pintarDrawer();
    drawer.overlay.hidden = false;
    document.body.classList.add("cart-open");
    requestAnimationFrame(() => {
      drawer.overlay.classList.add("open");
      drawer.close.focus();
    });
  }

  function cerrar() {
    drawer.overlay.classList.remove("open");
    document.body.classList.remove("cart-open");
    setTimeout(() => {
      drawer.overlay.hidden = true;
    }, 220);
    if (focoPrevio && typeof focoPrevio.focus === "function") focoPrevio.focus();
  }

  function pintarDrawer() {
    if (items.length === 0 && paso === "datos") paso = "carrito";
    drawer.body.innerHTML = "";
    drawer.footer.innerHTML = "";
    drawer.back.hidden = paso !== "datos";
    if (paso === "carrito") pintarPasoCarrito();
    else if (paso === "datos") pintarPasoDatos();
    else pintarPasoEnviado();
  }

  function pintarPasoCarrito() {
    drawer.title.textContent = "Tu pedido";
    if (items.length === 0) {
      const vacio = el("div", { class: "cart-empty" });
      vacio.appendChild(el("span", { class: "cart-empty__icon" }, trustedHtml(ICON_CART)));
      vacio.appendChild(el("p", { class: "cart-empty__title" }, "Tu carrito está vacío"));
      vacio.appendChild(el("p", { class: "cart-empty__text" }, "Agrega productos del catálogo para armar tu pedido."));
      const seguir = el("button", { type: "button", class: "cart-btn cart-btn--secondary" }, "Ver catálogo");
      seguir.addEventListener("click", cerrar);
      vacio.appendChild(seguir);
      drawer.body.appendChild(vacio);
      return;
    }

    const lista = el("ul", { class: "cart-list" });
    items.forEach((item) => {
      const li = el("li", { class: "cart-item" });
      const info = el("div", { class: "cart-item__info" });
      info.appendChild(el("p", { class: "cart-item__name" }, item.name));
      const meta = [item.weight, item.variant, etiquetaTipo(item.priceType)].filter(Boolean).join(" · ");
      info.appendChild(el("p", { class: "cart-item__meta" }, meta));
      info.appendChild(el("p", { class: "cart-item__unit" }, `${clp(item.unitPrice)} c/u`));

      const acciones = el("div", { class: "cart-item__actions" });
      const subtotal = el("p", { class: "cart-item__subtotal" }, clp(item.qty * item.unitPrice));
      acciones.appendChild(
        crearStepper(
          item.qty,
          (q) => {
            if (q === 0) {
              eliminar(item.key); // redibuja la lista
              return;
            }
            // Actualización en el lugar: conserva el foco en el botón +/− presionado.
            item.qty = q;
            guardarCarrito();
            pintarBoton();
            subtotal.textContent = clp(item.qty * item.unitPrice);
            refrescarTotal();
          },
          { min: 0, etiqueta: `Cantidad de ${item.name}` }
        )
      );
      acciones.appendChild(subtotal);
      const quitar = el(
        "button",
        { type: "button", class: "cart-item__remove", "aria-label": `Eliminar ${item.name} del carrito` },
        trustedHtml(ICON_TRASH)
      );
      quitar.addEventListener("click", () => eliminar(item.key));
      acciones.appendChild(quitar);

      li.appendChild(info);
      li.appendChild(acciones);
      lista.appendChild(li);
    });
    drawer.body.appendChild(lista);

    const vaciarBtn = el("button", { type: "button", class: "cart-link" }, "Vaciar carrito");
    vaciarBtn.addEventListener("click", () => {
      if (confirm("¿Quitar todos los productos del carrito?")) vaciar();
    });
    drawer.body.appendChild(vaciarBtn);

    pintarTotal();
    const continuar = el("button", { type: "button", class: "cart-btn cart-btn--primary" }, "Continuar con el pedido");
    continuar.addEventListener("click", () => {
      paso = "datos";
      pintarDrawer();
      const primero = drawer.body.querySelector("input");
      if (primero) primero.focus();
    });
    drawer.footer.appendChild(continuar);
  }

  let totalEls = null;

  function pintarTotal() {
    const fila = el("div", { class: "cart-total" });
    totalEls = {
      label: el("span", { class: "cart-total__label" }),
      value: el("span", { class: "cart-total__value" }),
    };
    fila.appendChild(totalEls.label);
    fila.appendChild(totalEls.value);
    drawer.footer.appendChild(fila);
    refrescarTotal();
  }

  function refrescarTotal() {
    if (!totalEls) return;
    const unidades = totalUnidades();
    totalEls.label.textContent = `Total · ${unidades} producto${unidades > 1 ? "s" : ""}`;
    totalEls.value.textContent = clp(totalPrecio());
  }

  function campo(form, { id, label, type = "text", required = false, autocomplete, placeholder, textarea = false, valor = "" }) {
    const wrap = el("div", { class: "cart-field" });
    wrap.appendChild(el("label", { class: "cart-field__label", for: id }, label + (required ? " *" : "")));
    const input = el(textarea ? "textarea" : "input", { id, name: id, class: "cart-field__input" });
    if (!textarea) input.type = type;
    if (textarea) input.rows = 3;
    if (required) input.required = true;
    if (autocomplete) input.setAttribute("autocomplete", autocomplete);
    if (placeholder) input.placeholder = placeholder;
    input.maxLength = textarea ? 500 : 120;
    input.value = valor || "";
    wrap.appendChild(input);
    const error = el("p", { class: "cart-field__error", id: `${id}-error` });
    error.hidden = true;
    wrap.appendChild(error);
    form.appendChild(wrap);
    return { wrap, input, error };
  }

  function pintarPasoDatos() {
    drawer.title.textContent = "Tus datos";
    const guardado = leerCliente();
    const form = el("form", { class: "cart-form", novalidate: "" });

    const nombre = campo(form, { id: "c-nombre", label: "Nombre", required: true, autocomplete: "name", valor: guardado.nombre });
    const telefono = campo(form, {
      id: "c-telefono",
      label: "Teléfono",
      type: "tel",
      required: true,
      autocomplete: "tel",
      placeholder: "+56 9 1234 5678",
      valor: guardado.telefono,
    });

    const entregaBox = el("fieldset", { class: "cart-field cart-choice" });
    entregaBox.appendChild(el("legend", { class: "cart-field__label" }, "Entrega *"));
    const entregaActual = guardado.entrega === "retiro" ? "retiro" : "despacho";
    [
      ["despacho", "Despacho a domicilio"],
      ["retiro", "Retiro en tienda"],
    ].forEach(([valor, texto]) => {
      const opt = el("label", { class: "cart-choice__option" });
      const radio = el("input", { type: "radio", name: "c-entrega", value: valor });
      radio.checked = valor === entregaActual;
      opt.appendChild(radio);
      opt.appendChild(el("span", {}, texto));
      entregaBox.appendChild(opt);
    });
    form.appendChild(entregaBox);

    const direccion = campo(form, {
      id: "c-direccion",
      label: "Dirección",
      required: true,
      autocomplete: "street-address",
      placeholder: "Calle, número, depto.",
      valor: guardado.direccion,
    });
    const comuna = campo(form, { id: "c-comuna", label: "Comuna", autocomplete: "address-level2", valor: guardado.comuna });
    const comentarios = campo(form, {
      id: "c-comentarios",
      label: "Comentarios",
      textarea: true,
      placeholder: "Horario de entrega, indicaciones, etc.",
    });

    function entregaSeleccionada() {
      const r = form.querySelector('input[name="c-entrega"]:checked');
      return r ? r.value : "despacho";
    }
    function actualizarEntrega() {
      const esDespacho = entregaSeleccionada() === "despacho";
      direccion.wrap.hidden = !esDespacho;
      comuna.wrap.hidden = !esDespacho;
      direccion.input.required = esDespacho;
    }
    form.querySelectorAll('input[name="c-entrega"]').forEach((r) => r.addEventListener("change", actualizarEntrega));
    actualizarEntrega();

    function datos() {
      return {
        nombre: nombre.input.value.trim(),
        telefono: telefono.input.value.trim(),
        entrega: entregaSeleccionada(),
        direccion: direccion.input.value.trim(),
        comuna: comuna.input.value.trim(),
        comentarios: comentarios.input.value.trim(),
      };
    }
    form.addEventListener("input", () => {
      const { comentarios: _omitido, ...recordar } = datos();
      guardarCliente(recordar);
    });

    function marcar(c, mensaje) {
      c.error.textContent = mensaje || "";
      c.error.hidden = !mensaje;
      c.input.classList.toggle("is-invalid", Boolean(mensaje));
      if (mensaje) c.input.setAttribute("aria-describedby", c.error.id);
      else c.input.removeAttribute("aria-describedby");
      c.input.setAttribute("aria-invalid", mensaje ? "true" : "false");
      return !mensaje;
    }

    function validar(d) {
      const errores = [
        marcar(nombre, d.nombre.length < 2 ? "Ingresa tu nombre." : ""),
        marcar(telefono, d.telefono.replace(/\D/g, "").length < 8 ? "Ingresa un teléfono válido." : ""),
        marcar(direccion, d.entrega === "despacho" && d.direccion.length < 4 ? "Ingresa la dirección de despacho." : ""),
      ];
      const primerInvalido = form.querySelector(".is-invalid");
      if (primerInvalido) primerInvalido.focus();
      return errores.every(Boolean);
    }

    drawer.body.appendChild(form);

    const numeroValido = normalizarWhatsapp(negocio.whatsapp);
    if (catalogoListo && !numeroValido) {
      drawer.body.appendChild(
        el(
          "p",
          { class: "cart-notice" },
          "Por ahora no es posible enviar pedidos por WhatsApp. Escríbenos a través de los datos de contacto del pie de página."
        )
      );
    }

    pintarTotal();
    const enviar = el("button", { type: "submit", class: "cart-btn cart-btn--whatsapp" });
    enviar.appendChild(el("span", { class: "cart-btn__icon" }, trustedHtml(ICON_WHATSAPP)));
    enviar.appendChild(el("span", {}, "Enviar pedido por WhatsApp"));
    enviar.setAttribute("form", "cart-form");
    form.id = "cart-form";
    enviar.disabled = !numeroValido;
    drawer.footer.appendChild(enviar);

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const d = datos();
      if (!validar(d)) return;
      const url = urlWhatsapp(d);
      if (!url) return;
      ultimaUrl = url;
      window.open(url, "_blank", "noopener");
      paso = "enviado";
      pintarDrawer();
    });
  }

  function pintarPasoEnviado() {
    drawer.title.textContent = "¡Pedido listo!";
    const box = el("div", { class: "cart-empty" });
    box.appendChild(el("span", { class: "cart-empty__icon cart-empty__icon--ok" }, trustedHtml(ICON_WHATSAPP)));
    box.appendChild(el("p", { class: "cart-empty__title" }, "Abrimos WhatsApp con tu pedido"));
    box.appendChild(
      el("p", { class: "cart-empty__text" }, "Solo falta presionar enviar en WhatsApp. Te responderemos para confirmar el pedido.")
    );
    const reabrir = el("a", { class: "cart-link", href: ultimaUrl, target: "_blank", rel: "noopener" }, "¿No se abrió? Toca aquí");
    box.appendChild(reabrir);
    drawer.body.appendChild(box);

    const nuevo = el("button", { type: "button", class: "cart-btn cart-btn--primary" }, "Vaciar carrito y seguir comprando");
    nuevo.addEventListener("click", () => {
      vaciar();
      paso = "carrito";
      cerrar();
    });
    const mantener = el("button", { type: "button", class: "cart-btn cart-btn--secondary" }, "Mantener carrito");
    mantener.addEventListener("click", () => {
      paso = "carrito";
      pintarDrawer();
    });
    drawer.footer.appendChild(nuevo);
    drawer.footer.appendChild(mantener);
  }

  // Si el carrito cambia en otra pestaña, se refleja aquí.
  window.addEventListener("storage", (e) => {
    if (e.key !== STORAGE_KEY) return;
    items = leerCarrito();
    pintarBoton();
    if (!drawer.overlay.hidden) pintarDrawer();
  });

  pintarBoton();

  return { sincronizar, crearBotonTarjeta, crearSeccionModal, abrir };
})();
