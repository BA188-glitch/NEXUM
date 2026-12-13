import { supabase } from "./supabase-client.js";

const guest = document.getElementById("menu-visitante");
const account = document.getElementById("menu-conta");
const greeting = document.getElementById("saudacao-conta");
const signOut = document.getElementById("sair-conta");
const status = document.getElementById("status-conta");

function showSession(session) {
    const user = session?.user;
    guest.hidden = Boolean(user);
    account.hidden = !user;

    const metadata = user?.user_metadata ?? {};
    const name = [metadata.nome, metadata.full_name, metadata.name]
        .find(value => typeof value === "string" && value.trim());
    greeting.textContent = user && name ? "Olá, " + name.trim().slice(0, 80) + "!" : user ? "Minha conta" : "";
}

supabase.auth.onAuthStateChange((_event, session) => showSession(session));

signOut.addEventListener("click", async () => {
    signOut.disabled = true;
    status.textContent = "";
    try {
        const { error } = await supabase.auth.signOut({ scope: "local" });
        if (error) throw error;
        showSession(null);
        status.textContent = "Você saiu da sua conta.";
    } catch {
        status.textContent = "Não foi possível sair. Tente novamente.";
    } finally {
        signOut.disabled = false;
    }
});
