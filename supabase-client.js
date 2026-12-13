import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const supabaseUrl = "https://nyeugvhwwnngnwmlrehu.supabase.co";
const supabaseKey = "sb_publishable_ZJf5_2IPuZ5vj3IYWwirTw_tBqsroMw";

export const supabase = createClient(supabaseUrl, supabaseKey);

supabase.auth.getSession().then(({ error }) => {
    if (error) {
        console.error("Erro na conexão:", error.message);
    } else {
        console.log("Supabase inicializado. Sessão consultada.");
    }
});