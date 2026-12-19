// NEXUM — Autenticação moderna (Senha, Link mágico, Recuperação e Sessão Ativa)

const cabecalhoAuth = document.getElementById("cabecalho-auth");
const tabsContainer = document.getElementById("auth-tabs");
const tabSenha = document.getElementById("tab-senha");
const tabMagico = document.getElementById("tab-magico");

const formulario = document.getElementById("form-login");
const campoEmail = document.getElementById("email");
const erroEmail = document.getElementById("erro-email");
const grupoSenha = document.getElementById("grupo-senha");
const campoSenha = document.getElementById("senha");
const erroSenha = document.getElementById("erro-senha");
const botaoMostrar = document.getElementById("mostrar-senha");
const riscoOlho = document.getElementById("risco-olho");
const avisoCapsLock = document.getElementById("aviso-capslock");
const notaMagico = document.getElementById("nota-magico");
const botaoEntrar = formulario.querySelector('button[type="submit"]');
const textoBotaoEntrar = document.getElementById("texto-botao-entrar");
const botaoReenviar = document.getElementById("reenviar-confirmacao");
const botaoRecuperar = document.getElementById("recuperar-senha");

const formRecuperar = document.getElementById("form-recuperar");
const botaoVoltarLogin = document.getElementById("voltar-login");
const campoEmailRecuperar = document.getElementById("email-recuperar");
const erroEmailRecuperar = document.getElementById("erro-email-recuperar");
const botaoEnviarRecuperacao = document.getElementById("enviar-recuperacao");

const formNovaSenha = document.getElementById("form-nova-senha");
const campoNovaSenha = document.getElementById("nova-senha");
const erroNovaSenha = document.getElementById("erro-nova-senha");
const botaoMostrarNova = document.getElementById("mostrar-nova-senha");
const riscoOlhoNova = document.getElementById("risco-olho-nova");
const avisoCapsLockNova = document.getElementById("aviso-capslock-nova");
const forcaBarra = document.getElementById("forca-barra");
const forcaTexto = document.getElementById("forca-texto");
const reqTamanho = document.getElementById("req-tamanho");
const reqCaixa = document.getElementById("req-caixa");
const reqNumero = document.getElementById("req-numero");
const campoConfirmarNova = document.getElementById("confirmar-nova-senha");
const erroConfirmarSenha = document.getElementById("erro-confirmar-senha");
const botaoSalvarNovaSenha = document.getElementById("salvar-nova-senha");

const sessaoAtiva = document.getElementById("sessao-ativa");
const authContainer = document.getElementById("auth-container");
const sessaoAvatar = document.getElementById("sessao-avatar");
const sessaoNome = document.getElementById("sessao-nome");
const sessaoEmail = document.getElementById("sessao-email");
const sessaoPapel = document.getElementById("sessao-papel");
const botaoSairSessao = document.getElementById("sair-sessao");

const mensagem = document.getElementById("login-status");

const originalReenviarText = botaoReenviar.textContent.trim();
const originalRecuperarText = botaoEnviarRecuperacao.querySelector(".btn-label").textContent.trim();
const cooldownTimers = new WeakMap();

let authMode = "password";
let inRecoveryMode = isRecoveryUrl();
let supabaseModulePromise = null;

function getSupabase() {
    if (!supabaseModulePromise) {
        supabaseModulePromise = import("./supabase-client.js").then((mod) => mod.supabase);
    }
    return supabaseModulePromise;
}

function isRecoveryUrl() {
    const hash = window.location.hash || "";
    const search = window.location.search || "";
    return /(^|[?&#])type=recovery(&|$)/.test(hash) || /(^|[?&#])type=recovery(&|$)/.test(search);
}

function setStatus(text, tone = "info") {
    mensagem.textContent = text;
    if (text) {
        mensagem.setAttribute("data-tone", tone);
    } else {
        mensagem.setAttribute("data-tone", "");
    }
}

function setFieldError(inputEl, errorEl, msg) {
    if (!inputEl || !errorEl) return;
    errorEl.textContent = msg;
    if (msg) {
        inputEl.setAttribute("aria-invalid", "true");
    } else {
        inputEl.removeAttribute("aria-invalid");
    }
}

function isValidEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function setLoading(buttonEl, loading, loadingLabel) {
    if (!buttonEl) return;
    const labelEl = buttonEl.querySelector(".btn-label");
    if (loading) {
        if (labelEl && !buttonEl.dataset.originalLabel) {
            buttonEl.dataset.originalLabel = labelEl.textContent;
        }
        if (labelEl && loadingLabel) {
            labelEl.textContent = loadingLabel;
        }
        buttonEl.disabled = true;
        buttonEl.setAttribute("aria-busy", "true");
        buttonEl.classList.add("is-loading");
    } else {
        if (labelEl && buttonEl.dataset.originalLabel && !cooldownTimers.has(buttonEl)) {
            labelEl.textContent = buttonEl.dataset.originalLabel;
            delete buttonEl.dataset.originalLabel;
        }
        if (!cooldownTimers.has(buttonEl)) {
            buttonEl.disabled = false;
        }
        buttonEl.removeAttribute("aria-busy");
        buttonEl.classList.remove("is-loading");
    }
}

function startCooldown(buttonEl, seconds, originalText) {
    if (!buttonEl) return;
    const existing = cooldownTimers.get(buttonEl);
    if (existing) window.clearInterval(existing);

    const labelEl = buttonEl.querySelector(".btn-label") || buttonEl;
    let remaining = seconds;
    buttonEl.disabled = true;
    buttonEl.dataset.cooldown = "true";
    labelEl.textContent = `Aguarde ${remaining}s...`;

    const timer = window.setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
            window.clearInterval(timer);
            cooldownTimers.delete(buttonEl);
            delete buttonEl.dataset.cooldown;
            delete buttonEl.dataset.originalLabel;
            labelEl.textContent = originalText;
            buttonEl.disabled = false;
            return;
        }
        labelEl.textContent = `Aguarde ${remaining}s...`;
    }, 1000);

    cooldownTimers.set(buttonEl, timer);
}

function evaluatePasswordStrength(pw) {
    const length = pw.length >= 8;
    const caseMix = /[a-z]/.test(pw) && /[A-Z]/.test(pw);
    const number = /\d/.test(pw);
    const special = /[^A-Za-z0-9]/.test(pw);

    let score = 0;
    if (length) score += 1;
    if (caseMix) score += 1;
    if (number) score += 1;
    if (special || pw.length >= 12) score += 1;
    if (!pw.length) score = 0;

    const labels = ["Força da senha", "Fraca", "Razoável", "Boa", "Forte"];
    return {
        score,
        label: labels[score],
        checks: { length, caseMix, number }
    };
}

function updateStrengthUI(pw) {
    const result = evaluatePasswordStrength(pw);
    if (forcaBarra) forcaBarra.setAttribute("data-score", String(result.score));
    if (forcaTexto) {
        forcaTexto.textContent = result.score === 0 ? result.label : `Senha ${result.label.toLowerCase()}`;
        forcaTexto.setAttribute("data-score", String(result.score));
    }
    if (reqTamanho) reqTamanho.setAttribute("data-ok", String(result.checks.length));
    if (reqCaixa) reqCaixa.setAttribute("data-ok", String(result.checks.caseMix));
    if (reqNumero) reqNumero.setAttribute("data-ok", String(result.checks.number));
}

function setupPasswordToggle(inputEl, toggleBtn, slashPath, showLabel, hideLabel) {
    if (!inputEl || !toggleBtn) return;
    toggleBtn.addEventListener("click", () => {
        const mostrar = inputEl.type === "password";
        inputEl.type = mostrar ? "text" : "password";
        toggleBtn.setAttribute("aria-label", mostrar ? hideLabel : showLabel);
        toggleBtn.setAttribute("aria-pressed", String(mostrar));
        if (slashPath) slashPath.style.display = mostrar ? "block" : "none";
    });
}

function setupCapsLockListener(inputEl, badgeEl) {
    if (!inputEl || !badgeEl) return;
    const sync = (event) => {
        const on = Boolean(event.getModifierState?.("CapsLock"));
        badgeEl.hidden = !on;
    };
    inputEl.addEventListener("keydown", sync);
    inputEl.addEventListener("keyup", sync);
    inputEl.addEventListener("blur", () => {
        badgeEl.hidden = true;
    });
}

function setMode(mode) {
    authMode = mode;
    const isMagic = mode === "magic";

    tabSenha.setAttribute("aria-selected", String(!isMagic));
    tabMagico.setAttribute("aria-selected", String(isMagic));
    grupoSenha.hidden = isMagic;
    notaMagico.hidden = !isMagic;
    botaoReenviar.hidden = isMagic;
    botaoReenviar.classList.remove("is-highlighted");
    campoSenha.required = !isMagic;

    if (!cooldownTimers.has(botaoEntrar)) {
        const nextLabel = isMagic ? "Enviar link mágico" : "Entrar";
        textoBotaoEntrar.textContent = nextLabel;
        botaoEntrar.dataset.originalLabel = nextLabel;
    }

    setFieldError(campoSenha, erroSenha, "");
    setStatus("");
}

function showView(view) {
    // view: "login" | "recovery" | "new-password" | "session"
    const isSession = view === "session";
    sessaoAtiva.hidden = !isSession;
    authContainer.hidden = isSession;

    if (isSession) return;

    const showLogin = view === "login";
    cabecalhoAuth.hidden = !showLogin;
    tabsContainer.hidden = !showLogin;
    formulario.hidden = !showLogin;
    formRecuperar.hidden = view !== "recovery";
    formNovaSenha.hidden = view !== "new-password";
    setStatus("");
}

function getInitials(name, email) {
    const source = (name || email || "NX").trim();
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return source.slice(0, 2).toUpperCase();
}

function showActiveSession(session) {
    const user = session?.user;
    if (!user) {
        showView(inRecoveryMode ? "new-password" : "login");
        return;
    }
    const meta = user.user_metadata ?? {};
    const displayName = [meta.nome, meta.full_name, meta.name]
        .find((value) => typeof value === "string" && value.trim())
        ?.trim() || "Conta Nexum";

    sessaoAvatar.textContent = getInitials(displayName === "Conta Nexum" ? "" : displayName, user.email);
    sessaoNome.textContent = displayName.slice(0, 80);
    sessaoEmail.textContent = user.email || "";

    const role = typeof meta.tipo_perfil === "string" ? meta.tipo_perfil.toLowerCase() : "";
    if (role === "aluno" || role === "mentor") {
        sessaoPapel.textContent = role === "mentor" ? "Mentor voluntário" : "Aluno";
        sessaoPapel.hidden = false;
    } else {
        sessaoPapel.hidden = true;
    }

    showView("session");
}

function isRateLimitError(error) {
    return error?.status === 429 ||
        ["over_email_send_rate_limit", "over_request_rate_limit"].includes(error?.code);
}

// --- Wiring UI Interactions ---

setupPasswordToggle(campoSenha, botaoMostrar, riscoOlho, "Mostrar senha", "Ocultar senha");
setupPasswordToggle(campoNovaSenha, botaoMostrarNova, riscoOlhoNova, "Mostrar nova senha", "Ocultar nova senha");
setupCapsLockListener(campoSenha, avisoCapsLock);
setupCapsLockListener(campoNovaSenha, avisoCapsLockNova);

tabSenha.addEventListener("click", () => setMode("password"));
tabMagico.addEventListener("click", () => setMode("magic"));

campoEmail.addEventListener("input", () => setFieldError(campoEmail, erroEmail, ""));
campoSenha.addEventListener("input", () => setFieldError(campoSenha, erroSenha, ""));
campoEmailRecuperar.addEventListener("input", () => setFieldError(campoEmailRecuperar, erroEmailRecuperar, ""));
campoNovaSenha.addEventListener("input", () => {
    updateStrengthUI(campoNovaSenha.value);
    setFieldError(campoNovaSenha, erroNovaSenha, "");
    if (campoConfirmarNova.value && campoConfirmarNova.value === campoNovaSenha.value) {
        setFieldError(campoConfirmarNova, erroConfirmarSenha, "");
    }
});
campoConfirmarNova.addEventListener("input", () => {
    if (campoConfirmarNova.value && campoConfirmarNova.value !== campoNovaSenha.value) {
        setFieldError(campoConfirmarNova, erroConfirmarSenha, "As senhas ainda não coincidem.");
    } else {
        setFieldError(campoConfirmarNova, erroConfirmarSenha, "");
    }
});

if (botaoRecuperar) {
    botaoRecuperar.addEventListener("click", () => {
        if (campoEmail.value.trim() && !campoEmailRecuperar.value.trim()) {
            campoEmailRecuperar.value = campoEmail.value.trim();
        }
        setFieldError(campoEmailRecuperar, erroEmailRecuperar, "");
        showView("recovery");
        campoEmailRecuperar.focus();
    });
}

botaoVoltarLogin.addEventListener("click", () => {
    showView("login");
    campoEmail.focus();
});

// --- Submit: Login com Senha ou Link Mágico ---

formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (botaoEntrar.disabled) return;

    const email = campoEmail.value.trim();
    const password = campoSenha.value;
    let valid = true;

    if (!email) {
        setFieldError(campoEmail, erroEmail, "Informe seu e-mail.");
        valid = false;
    } else if (!isValidEmail(email)) {
        setFieldError(campoEmail, erroEmail, "Digite um e-mail válido.");
        valid = false;
    } else {
        setFieldError(campoEmail, erroEmail, "");
    }

    if (authMode === "password") {
        if (!password) {
            setFieldError(campoSenha, erroSenha, "Digite sua senha.");
            valid = false;
        } else {
            setFieldError(campoSenha, erroSenha, "");
        }
    }

    if (!valid) {
        const firstInvalid = formulario.querySelector('[aria-invalid="true"]');
        firstInvalid?.focus();
        return;
    }

    botaoReenviar.classList.remove("is-highlighted");
    const isMagic = authMode === "magic";
    setLoading(botaoEntrar, true, isMagic ? "Enviando link..." : "Entrando...");
    setStatus(isMagic ? "Enviando seu link mágico..." : "Verificando suas credenciais...", "info");
    let redirecionando = false;

    try {
        const supabase = await getSupabase();

        if (isMagic) {
            const redirectTo = new URL("./index.html", window.location.href).href;
            const { error } = await supabase.auth.signInWithOtp({
                email,
                options: { emailRedirectTo: redirectTo }
            });

            if (error) {
                if (isRateLimitError(error)) {
                    setStatus("Limite de envio atingido. Aguarde alguns minutos e tente novamente.", "warning");
                    startCooldown(botaoEntrar, 60, "Enviar link mágico");
                } else {
                    setStatus("Não foi possível enviar o link mágico agora. Tente novamente.", "error");
                }
                return;
            }

            setStatus("Link mágico enviado! Confira sua caixa de entrada e o spam para entrar com um clique.", "success");
            startCooldown(botaoEntrar, 60, "Enviar link mágico");
            return;
        }

        const { error, data } = await supabase.auth.signInWithPassword({ email, password });

        if (error || !data?.session) {
            if (error?.code === "email_not_confirmed") {
                setStatus("Confirme seu e-mail antes de entrar. Se não recebeu o link, clique em Reenviar confirmação abaixo.", "warning");
                botaoReenviar.classList.add("is-highlighted");
            } else if (error?.code === "invalid_credentials") {
                setStatus("E-mail ou senha incorretos. Confira seus dados ou recupere sua senha.", "error");
            } else if (isRateLimitError(error)) {
                setStatus("Muitas tentativas seguidas. Aguarde alguns minutos antes de tentar novamente.", "warning");
            } else {
                setStatus("Não foi possível entrar agora. Tente novamente.", "error");
            }
            return;
        }

        campoSenha.value = "";
        setStatus("Login confirmado. Abrindo o início...", "success");
        redirecionando = true;
        window.location.assign("./index.html");
    } catch {
        setStatus("Não foi possível conectar ao serviço de login. Verifique sua internet e tente novamente.", "error");
    } finally {
        if (!redirecionando) setLoading(botaoEntrar, false);
    }
});

// --- Submit: Recuperação de Senha ---

formRecuperar.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (botaoEnviarRecuperacao.disabled) return;

    const email = campoEmailRecuperar.value.trim();
    if (!email || !isValidEmail(email)) {
        setFieldError(campoEmailRecuperar, erroEmailRecuperar, "Informe um e-mail válido para recuperação.");
        campoEmailRecuperar.focus();
        return;
    }

    setFieldError(campoEmailRecuperar, erroEmailRecuperar, "");
    setLoading(botaoEnviarRecuperacao, true, "Enviando...");
    setStatus("Solicitando redefinição de senha...", "info");
    let aguardar = false;

    try {
        const supabase = await getSupabase();
        const redirectTo = new URL("./entrar.html", window.location.href).href;
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });

        if (isRateLimitError(error)) {
            aguardar = true;
            setStatus("Limite de envio atingido. Aguarde alguns minutos e tente novamente.", "warning");
        } else if (error && error.status >= 500) {
            setStatus("Não foi possível solicitar a recuperação agora. Tente mais tarde.", "error");
        } else {
            aguardar = true;
            setStatus("Se existir uma conta para esse e-mail, enviamos instruções para redefinir a senha. Confira a caixa de entrada e o spam.", "success");
        }
    } catch {
        setStatus("Não foi possível conectar para recuperar a senha. Tente novamente.", "error");
    } finally {
        setLoading(botaoEnviarRecuperacao, false);
        if (aguardar) {
            startCooldown(botaoEnviarRecuperacao, 60, originalRecuperarText);
        }
    }
});

// --- Submit: Definir Nova Senha ---

formNovaSenha.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (botaoSalvarNovaSenha.disabled) return;

    const newPassword = campoNovaSenha.value;
    const confirmPassword = campoConfirmarNova.value;
    let valid = true;

    if (newPassword.length < 8) {
        setFieldError(campoNovaSenha, erroNovaSenha, "A nova senha precisa ter pelo menos 8 caracteres.");
        valid = false;
    } else {
        setFieldError(campoNovaSenha, erroNovaSenha, "");
    }

    if (confirmPassword !== newPassword) {
        setFieldError(campoConfirmarNova, erroConfirmarSenha, "As senhas não coincidem.");
        valid = false;
    } else {
        setFieldError(campoConfirmarNova, erroConfirmarSenha, "");
    }

    if (!valid) {
        formNovaSenha.querySelector('[aria-invalid="true"]')?.focus();
        return;
    }

    setLoading(botaoSalvarNovaSenha, true, "Salvando...");
    setStatus("Atualizando sua senha...", "info");
    let redirecionando = false;

    try {
        const supabase = await getSupabase();
        const { error } = await supabase.auth.updateUser({ password: newPassword });

        if (error) {
            if (error.code === "weak_password") {
                setStatus("A senha não atende aos requisitos mínimos de segurança. Use letras e números.", "warning");
            } else {
                setStatus("Não foi possível atualizar sua senha. Solicite um novo link de recuperação.", "error");
            }
            return;
        }

        campoNovaSenha.value = "";
        campoConfirmarNova.value = "";
        updateStrengthUI("");
        inRecoveryMode = false;
        setStatus("Senha atualizada com sucesso! Entrando na Nexum...", "success");
        redirecionando = true;
        window.location.assign("./index.html");
    } catch {
        setStatus("Não foi possível conectar para atualizar sua senha. Tente novamente.", "error");
    } finally {
        if (!redirecionando) setLoading(botaoSalvarNovaSenha, false);
    }
});

// --- Reenviar confirmação de cadastro ---

botaoReenviar.addEventListener("click", async () => {
    if (botaoReenviar.disabled || botaoEntrar.disabled) return;

    const email = campoEmail.value.trim();
    if (!email || !isValidEmail(email)) {
        setFieldError(campoEmail, erroEmail, "Informe seu e-mail acima para reenviar a confirmação.");
        campoEmail.focus();
        return;
    }

    setFieldError(campoEmail, erroEmail, "");
    botaoReenviar.disabled = true;
    botaoEntrar.disabled = true;
    setStatus("Solicitando reenvio da confirmação...", "info");
    let aguardar = false;

    try {
        const supabase = await getSupabase();
        const { error } = await supabase.auth.resend({ type: "signup", email });
        if (isRateLimitError(error)) {
            aguardar = true;
            setStatus("Limite de reenvio atingido. Tente novamente mais tarde.", "warning");
        } else if (error && (error.status >= 500 ||
            ["email_address_not_authorized", "signup_disabled"].includes(error.code))) {
            setStatus("Não foi possível solicitar o reenvio agora. Tente mais tarde.", "error");
        } else {
            aguardar = true;
            setStatus("Se houver uma confirmação pendente para esse e-mail, confira a caixa de entrada e o spam.", "success");
        }
    } catch {
        setStatus("Não foi possível conectar para reenviar. Tente novamente.", "error");
    } finally {
        if (!cooldownTimers.has(botaoEntrar)) botaoEntrar.disabled = false;
        if (aguardar) {
            startCooldown(botaoReenviar, 60, originalReenviarText);
        } else {
            botaoReenviar.disabled = false;
        }
    }
});

// --- Sair da Sessão Ativa ---

botaoSairSessao.addEventListener("click", async () => {
    setLoading(botaoSairSessao, true, "Saindo...");
    try {
        const supabase = await getSupabase();
        const { error } = await supabase.auth.signOut({ scope: "local" });
        if (error) throw error;
        showView("login");
        setStatus("Você saiu da sua conta com segurança.", "info");
    } catch {
        setStatus("Não foi possível encerrar a sessão agora. Tente novamente.", "error");
    } finally {
        setLoading(botaoSairSessao, false);
    }
});

// --- Inicialização & Sessão ---

botaoEntrar.disabled = false;
botaoReenviar.disabled = false;
setStatus("");

if (inRecoveryMode) {
    showView("new-password");
}

getSupabase()
    .then((supabase) => {
        supabase.auth.onAuthStateChange((event, session) => {
            if (event === "PASSWORD_RECOVERY") {
                inRecoveryMode = true;
                showView("new-password");
                setStatus("Link validado! Defina sua nova senha abaixo.", "info");
                return;
            }
            if (event === "SIGNED_OUT") {
                inRecoveryMode = false;
                showView("login");
                return;
            }
            if (session && !inRecoveryMode) {
                showActiveSession(session);
            }
        });

        return supabase.auth.getSession().then(({ data }) => {
            if (data?.session && !inRecoveryMode) {
                showActiveSession(data.session);
            }
        });
    })
    .catch(() => {
        // Mantém o formulário utilizável; erro de rede é exibido no envio.
    });
