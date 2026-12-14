import { useEffect } from "react";
import { AppState } from "react-native";
import { createAudioPlayer, setAudioModeAsync } from "expo-audio";
import { supabase } from "./supabase";
import { OrderAlertTracker, type AlertOrder } from "./order-alert-tracker";
export function useOrderAlerts(
  storeId: string,
  onError: (message: string) => void,
) {
  useEffect(() => {
    const tracker = new OrderAlertTracker(),
      player = createAudioPlayer(require("../assets/order-alert.wav"));
    player.loop = true;
    player.volume = 1;
    let alive = true,
      loading = false;
    function reconcile() {
      try {
        if (AppState.currentState === "active" && tracker.pending.size) {
          if (!player.playing) player.play();
        } else player.pause();
      } catch {
        if (alive) onError("Não foi possível tocar o alerta de novos pedidos.");
      }
    }
    void setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: false,
    }).catch(() => {
      if (alive) onError("Não foi possível preparar o som de novos pedidos.");
    });
    async function sync() {
      if (!alive || loading) return;
      loading = true;
      const revision = tracker.revision;
      try {
        const list: AlertOrder[] = [];
        for (let from = 0; ; from += 100) {
          const { data, error } = await supabase
            .from("pedidos")
            .select("id,status,deleted_at,data_criacao")
            .eq("tenant_id", storeId)
            .eq("status", "novo")
            .is("deleted_at", null)
            .order("id")
            .range(from, from + 99);
          if (error) throw error;
          list.push(...(data || []));
          if (!data || data.length < 100) break;
        }
        if (!alive) return;
        tracker.snapshot(list, revision);
        onError("");
        if (alive) reconcile();
      } catch {
        if (alive)
          onError("A conexão dos alertas está instável. Confira os pedidos.");
      } finally {
        loading = false;
      }
    }
    const channel = supabase
      .channel(`android-alerts-${storeId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "pedidos",
          filter: `tenant_id=eq.${storeId}`,
        },
        (payload) => {
          if (!alive) return;
          if (payload.eventType === "DELETE") {
            const old = payload.old as { id?: string };
            if (old.id) tracker.remove(old.id);
            reconcile();
            return;
          }
          const row = payload.new as AlertOrder;
          if (row?.id) {
            tracker.receive(row);
            reconcile();
          } else void sync();
        },
      )
      .subscribe(status => { if (alive && status === "SUBSCRIBED") void sync(); });
    void sync();
    const timer = setInterval(() => {
      if (AppState.currentState === "active") { reconcile(); void sync(); }
    }, 5000);
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void sync();
      else player.pause();
    });
    return () => {
      alive = false;
      clearInterval(timer);
      listener.remove();
      void supabase.removeChannel(channel);
      player.remove();
    };
  }, [storeId, onError]);
}
