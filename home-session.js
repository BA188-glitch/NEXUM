import { supabase } from "./supabase-client.js";

const headerWrap = document.querySelector(".site-header-wrap");
const header = document.querySelector(".cabecalho");
const menuToggle = document.getElementById("menu-toggle");
const mainNav = document.querySelector(".menu-principal");

if (headerWrap) {
    const syncScroll = () => {
        headerWrap.classList.toggle("is-scrolled", window.scrollY > 8);
    };
    syncScroll();
    window.addEventListener("scroll", syncScroll, { passive: true });
}

if (header && menuToggle && mainNav) {
    const setMenuOpen = (open) => {
        header.classList.toggle("menu-aberto", open);
        menuToggle.setAttribute("aria-expanded", String(open));
        menuToggle.setAttribute("aria-label", open ? "Fechar menu de navegação" : "Abrir menu de navegação");
    };

    menuToggle.addEventListener("click", () => {
        setMenuOpen(!header.classList.contains("menu-aberto"));
    });

    mainNav.addEventListener("click", (event) => {
        if (event.target.closest("a")) setMenuOpen(false);
    });

    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && header.classList.contains("menu-aberto")) {
            setMenuOpen(false);
            menuToggle.focus();
        }
    });
}

const guest = document.getElementById("menu-visitante");
const account = document.getElementById("menu-conta");
const greeting = document.getElementById("saudacao-conta");
const signOut = document.getElementById("sair-conta");
const status = document.getElementById("status-conta");

function showSession(session) {
    if (!guest || !account) return;
    const user = session?.user;
    guest.hidden = Boolean(user);
    account.hidden = !user;

    if (greeting) {
        const metadata = user?.user_metadata ?? {};
        const name = [metadata.nome, metadata.full_name, metadata.name]
            .find(value => typeof value === "string" && value.trim());
        greeting.textContent = user && name ? "Olá, " + name.trim().slice(0, 80) + "!" : user ? "Minha conta" : "";
    }
}

if (guest && account) {
    supabase.auth.getSession().then(({ data }) => {
        showSession(data?.session ?? null);
    }).catch(() => {});

    supabase.auth.onAuthStateChange((_event, session) => showSession(session));
}

if (signOut) {
    signOut.addEventListener("click", async () => {
        signOut.disabled = true;
        if (status) status.textContent = "";
        try {
            const { error } = await supabase.auth.signOut({ scope: "local" });
            if (error) throw error;
            showSession(null);
            if (status) status.textContent = "Você saiu da sua conta.";
        } catch {
            if (status) status.textContent = "Não foi possível sair. Tente novamente.";
        } finally {
            signOut.disabled = false;
        }
    });
}
