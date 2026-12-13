const form = document.querySelector("#form-cadastro-aluno, #form-cadastro-mentor");
const role = { "form-cadastro-aluno": "aluno", "form-cadastro-mentor": "mentor" }[form.id];
const button = form.querySelector('button[type="submit"]');
const status = document.querySelector("#cadastro-auth-status");
const get = prefix => document.getElementById(prefix + "-" + role);
const name = get("nome");
const email = get("email");
const password = get("senha");
const confirmation = get("confirmar-senha");

form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (button.disabled || !form.reportValidity()) return;

    if (!name.value.trim()) {
        status.textContent = "Informe seu nome.";
        name.focus();
        return;
    }
    if (password.value !== confirmation.value) {
        status.textContent = "As senhas não coincidem.";
        confirmation.focus();
        return;
    }
    if (!form.querySelector('input[name="materias"]:checked')) {
        status.textContent = "Selecione pelo menos uma matéria.";
        form.querySelector('input[name="materias"]').focus();
        return;
    }

    button.disabled = true;
    status.textContent = "Enviando o cadastro...";
    try {
        const { supabase } = await import("./supabase-client.js");
        const { data, error } = await supabase.auth.signUp({
            email: email.value.trim(),
            password: password.value,
            options: { data: { nome: name.value.trim(), tipo_perfil: role } }
        });
        if (error) {
            const messages = {
                email_address_not_authorized: "O Supabase não está autorizado a enviar confirmação para este e-mail.",
                over_email_send_rate_limit: "O envio de e-mails atingiu o limite. Aguarde antes de tentar de novo.",
                over_request_rate_limit: "Muitas tentativas. Aguarde antes de tentar de novo.",
                email_exists: "Esse e-mail já tem cadastro. Use a página Entrar.",
                user_already_exists: "Esse e-mail já tem cadastro. Use a página Entrar.",
                weak_password: "A senha não atende aos requisitos do Supabase.",
                signup_disabled: "Novos cadastros estão desativados neste projeto.",
                email_provider_disabled: "O cadastro por e-mail está desativado neste projeto."
            };
            status.textContent = messages[error.code] ||
                "O Supabase não aceitou o cadastro. Código: " + (error.code || error.status || "não informado") + ".";
            return;
        }
        if (!data?.user) {
            status.textContent = "O Supabase não retornou uma conta. Tente novamente.";
            return;
        }
        password.value = "";
        confirmation.value = "";
        if (data.session) {
            status.textContent = "Conta criada. Abrindo o início...";
            window.location.assign("./index.html");
        } else {
            status.textContent = "Confira seu e-mail para confirmar a conta. Se já tiver uma conta, use Entrar.";
        }
    } catch {
        status.textContent = "Não foi possível conectar ao Supabase. Tente novamente.";
    } finally {
        button.disabled = false;
    }
});

button.disabled = false;
status.textContent = "";