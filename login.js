const formulario = document.getElementById("form-login");
const campoEmail = document.getElementById("email");
const campoSenha = document.getElementById("senha");
const botaoMostrar = document.getElementById("mostrar-senha");
const botaoEntrar = formulario.querySelector('button[type="submit"]');
const mensagem = document.getElementById("login-status");
const riscoOlho = document.getElementById("risco-olho");
const botaoReenviar = document.getElementById("reenviar-confirmacao");
const botaoRecuperar = document.getElementById("recuperar-senha");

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
                mensagem.textContent = "Confirme seu e-mail antes de entrar. Se não recebeu o link, use Reenviar confirmação.";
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

if (botaoRecuperar) {
    botaoRecuperar.addEventListener("click", async () => {
        if (botaoRecuperar.disabled || botaoEntrar.disabled) return;
        if (!campoEmail.value.trim()) {
            mensagem.textContent = "Digite seu e-mail acima e clique novamente em Esqueceu sua senha.";
            campoEmail.focus();
            return;
        }
        if (!campoEmail.reportValidity()) return;

        const email = campoEmail.value.trim();
        botaoRecuperar.disabled = true;
        botaoEntrar.disabled = true;
        mensagem.textContent = "Solicitando redefinição de senha...";
        let aguardar = false;

        try {
            const { supabase } = await import("./supabase-client.js");
            const { error } = await supabase.auth.resetPasswordForEmail(email);
            if (error?.status === 429 ||
                ["over_email_send_rate_limit", "over_request_rate_limit"].includes(error?.code)) {
                aguardar = true;
                mensagem.textContent = "Limite de envio atingido. Aguarde alguns minutos e tente novamente.";
            } else if (error && error.status >= 500) {
                mensagem.textContent = "Não foi possível solicitar a recuperação agora. Tente mais tarde.";
            } else {
                aguardar = true;
                mensagem.textContent = "Se existir uma conta para esse e-mail, enviamos instruções para redefinir a senha. Confira a caixa de entrada e o spam.";
            }
        } catch {
            mensagem.textContent = "Não foi possível conectar para recuperar a senha. Tente novamente.";
        } finally {
            botaoEntrar.disabled = false;
            if (aguardar) {
                window.setTimeout(() => { botaoRecuperar.disabled = false; }, 60000);
            } else {
                botaoRecuperar.disabled = false;
            }
        }
    });
}

botaoReenviar.addEventListener("click", async () => {
    if (botaoReenviar.disabled || botaoEntrar.disabled) return;
    if (!campoEmail.reportValidity()) return;

    const email = campoEmail.value.trim();
    botaoReenviar.disabled = true;
    botaoEntrar.disabled = true;
    mensagem.textContent = "Solicitando reenvio da confirmação...";
    let aguardar = false;

    try {
        const { supabase } = await import("./supabase-client.js");
        const { error } = await supabase.auth.resend({ type: "signup", email });
        if (error?.status === 429 ||
            ["over_email_send_rate_limit", "over_request_rate_limit"].includes(error?.code)) {
            aguardar = true;
            mensagem.textContent = "Limite de reenvio atingido. Tente novamente mais tarde.";
        } else if (error && (error.status >= 500 ||
            ["email_address_not_authorized", "signup_disabled"].includes(error.code))) {
            mensagem.textContent = "Não foi possível solicitar o reenvio. Tente mais tarde.";
        } else {
            aguardar = true;
            mensagem.textContent = "Se houver uma confirmação pendente para esse e-mail, confira a caixa de entrada e o spam.";
        }
    } catch {
        mensagem.textContent = "Não foi possível conectar para reenviar. Tente novamente.";
    } finally {
        botaoEntrar.disabled = false;
        if (aguardar) {
            window.setTimeout(() => { botaoReenviar.disabled = false; }, 60000);
        } else {
            botaoReenviar.disabled = false;
        }
    }
});

botaoEntrar.disabled = false;
botaoReenviar.disabled = false;
mensagem.textContent = "";
