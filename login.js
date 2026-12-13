const formulario = document.getElementById("form-login");
const campoEmail = document.getElementById("email");
const campoSenha = document.getElementById("senha");
const botaoMostrar = document.getElementById("mostrar-senha");
const botaoEntrar = formulario.querySelector('button[type="submit"]');
const mensagem = document.getElementById("login-status");
const riscoOlho = document.getElementById("risco-olho");

botaoMostrar.addEventListener("click", () => {
    const mostrar = campoSenha.type === "password";
    campoSenha.type = mostrar ? "text" : "password";
    botaoMostrar.setAttribute("aria-label", mostrar ? "Ocultar senha" : "Mostrar senha");
    botaoMostrar.setAttribute("aria-pressed", String(mostrar));
    if (riscoOlho) riscoOlho.style.display = mostrar ? "block" : "none";
});

formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (botaoEntrar.disabled) return;

    botaoEntrar.disabled = true;
    mensagem.textContent = "Entrando...";
    let redirecionando = false;

    try {
        const { supabase } = await import("./supabase-client.js");
        const { error, data } = await supabase.auth.signInWithPassword({
            email: campoEmail.value.trim(),
            password: campoSenha.value
        });

        if (error || !data?.session) {
            if (error?.code === "email_not_confirmed") {
                mensagem.textContent = "Confirme seu e-mail antes de entrar.";
            } else if (error?.code === "invalid_credentials") {
                mensagem.textContent = "E-mail ou senha incorretos.";
            } else {
                mensagem.textContent = "Não foi possível entrar. Tente novamente.";
            }
            return;
        }

        campoSenha.value = "";
        mensagem.textContent = "Login confirmado. Abrindo o início...";
        window.location.assign("./index.html");
        redirecionando = true;
    } catch {
        mensagem.textContent = "Não foi possível conectar ao serviço de login. Tente novamente.";
    } finally {
        if (!redirecionando) botaoEntrar.disabled = false;
    }
});

botaoEntrar.disabled = false;
mensagem.textContent = "";
