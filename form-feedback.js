// Tratamento gracioso para formulários institucionais (feedback e contato)
// Evita erro 404 em ambiente estático enquanto não há endpoint /api configurado.
const forms = document.querySelectorAll("[data-static-form]");

for (const form of forms) {
    const statusId = form.getAttribute("data-status-target");
    const statusEl = statusId ? document.getElementById(statusId) : null;
    const kind = form.getAttribute("data-static-form");

    form.addEventListener("submit", (event) => {
        event.preventDefault();
        if (!form.reportValidity()) return;

        const nameInput = form.querySelector('[name="name"]');
        const firstName = nameInput?.value?.trim().split(/\s+/)[0] || "";
        const greeting = firstName ? `${firstName}, obrigado` : "Obrigado";

        if (statusEl) {
            statusEl.classList.remove("is-error");
            statusEl.classList.add("is-success");
            statusEl.textContent = kind === "contato"
                ? `${greeting} por entrar em contato! Sua mensagem foi validada neste ambiente de demonstração.`
                : `${greeting} pelo seu feedback! Seu envio foi registrado localmente neste ambiente de demonstração.`;
        }

        form.reset();
    });

    form.addEventListener("reset", () => {
        if (statusEl) {
            statusEl.textContent = "";
            statusEl.classList.remove("is-success", "is-error");
        }
    });
}
