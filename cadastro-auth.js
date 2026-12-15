const form = document.querySelector("#form-cadastro-aluno, #form-cadastro-mentor");
const role = { "form-cadastro-aluno": "aluno", "form-cadastro-mentor": "mentor" }[form.id];
const button = form.querySelector('button[type="submit"]');
const status = document.querySelector("#cadastro-auth-status");
const get = prefix => document.getElementById(prefix + "-" + role);

const nameInput = get("nome");
const emailInput = get("email");
const passwordInput = get("senha");
const confirmationInput = get("confirmar-senha");
const photoInput = get("foto");
const levelSelect = document.getElementById("nivel-formacao");
const courseInput = get("curso");
const institutionInput = get("instituicao");
const bioInput = get("bio");
const availabilitySelect = get("disponibilidade");

const previewPhoto = document.getElementById("preview-foto");
const previewName = document.getElementById("preview-nome");
const previewSub = document.getElementById(role === "aluno" ? "preview-escolaridade" : "preview-curso");
const previewTags = document.getElementById("preview-tags");
const previewBio = document.getElementById("preview-bio");
const previewTurn = document.getElementById("preview-turno");
const charsLeft = document.getElementById("chars-restantes");

const defaultAvatar = previewPhoto?.src || "";
const turnLabels = {
    manha: "Manhã · 08h às 12h",
    tarde: "Tarde · 13h às 18h",
    noite: "Noite · 18h às 22h",
    fds: "Finais de semana",
    flexivel: "Horário flexível"
};

function updatePreview() {
    if (previewName && nameInput) {
        previewName.textContent = nameInput.value.trim() || "Seu Nome Aqui";
    }

    if (previewSub) {
        if (role === "aluno") {
            const levelText = levelSelect?.selectedOptions?.[0]?.value
                ? levelSelect.selectedOptions[0].textContent.trim()
                : "Escolaridade";
            const schoolText = institutionInput?.value.trim() || "Instituição";
            previewSub.textContent = `${levelText} · ${schoolText}`;
        } else {
            const courseText = courseInput?.value.trim() || "Seu Curso";
            const instText = institutionInput?.value.trim() || "Sua Instituição";
            previewSub.textContent = `${courseText} · ${instText}`;
        }
    }

    if (previewTags) {
        const checked = Array.from(form.querySelectorAll('input[name="materias"]:checked'))
            .map(item => item.value);
        previewTags.replaceChildren();
        const items = checked.length ? checked : ["Selecione matérias"];
        for (const label of items) {
            const chip = document.createElement("span");
            chip.className = "tag";
            chip.textContent = label;
            previewTags.append(chip);
        }
    }

    if (previewBio && bioInput) {
        const fallback = role === "aluno"
            ? "Sua descrição aparecerá aqui para os mentores conhecerem seus objetivos de aprendizagem."
            : "Sua descrição aparecerá aqui para os alunos conhecerem seu estilo de mentoria.";
        previewBio.textContent = bioInput.value.trim() || fallback;

        if (charsLeft) {
            const max = Number(bioInput.getAttribute("maxlength")) || 180;
            const remaining = Math.max(0, max - bioInput.value.length);
            charsLeft.textContent = String(remaining);
            charsLeft.closest(".contador-caracteres")?.classList.toggle("is-low", remaining <= 25);
        }
    }

    if (previewTurn && availabilitySelect) {
        previewTurn.textContent = turnLabels[availabilitySelect.value] || "Noite · 18h às 22h";
    }
}

function updatePhotoPreview() {
    if (!previewPhoto || !photoInput) return;
    const raw = photoInput.value.trim();
    if (!raw) {
        previewPhoto.src = defaultAvatar;
        return;
    }
    try {
        const parsed = new URL(raw);
        if (parsed.protocol === "https:") {
            previewPhoto.src = parsed.href;
        } else {
            previewPhoto.src = defaultAvatar;
        }
    } catch {
        previewPhoto.src = defaultAvatar;
    }
}

if (previewPhoto) {
    previewPhoto.addEventListener("error", () => {
        if (previewPhoto.src !== defaultAvatar) previewPhoto.src = defaultAvatar;
    });
}

form.addEventListener("input", updatePreview);
form.addEventListener("change", updatePreview);
photoInput?.addEventListener("change", updatePhotoPreview);
photoInput?.addEventListener("blur", updatePhotoPreview);
updatePreview();

const successModal = document.getElementById("modal-sucesso");
const closeSuccessBtn = document.getElementById("btn-fechar-sucesso");
closeSuccessBtn?.addEventListener("click", () => {
    successModal?.close();
    window.location.assign("./index.html");
});

form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (button.disabled || !form.reportValidity()) return;

    if (!nameInput.value.trim()) {
        status.textContent = "Informe seu nome.";
        nameInput.focus();
        return;
    }
    if (passwordInput.value !== confirmationInput.value) {
        status.textContent = "As senhas não coincidem.";
        confirmationInput.focus();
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
            email: emailInput.value.trim(),
            password: passwordInput.value,
            options: { data: { nome: nameInput.value.trim(), tipo_perfil: role } }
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
        passwordInput.value = "";
        confirmationInput.value = "";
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
