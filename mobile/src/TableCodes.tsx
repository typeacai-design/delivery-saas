import { useState } from "react";
import { Modal, ScrollView, View, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SvgXml } from "react-native-svg";
import qrCode from "qrcode-generator";
import * as Print from "expo-print";
import * as Clipboard from "expo-clipboard";
import { Button, Text, s } from "./ui";
import { supabase } from "./supabase";
import { checkStore } from "./catalog-api";
type Card = { numero: number; url: string; svg: string };
export function TableCodes({ storeId }: { storeId: string }) {
  const [cards, set] = useState<Card[]>([]),
    [busy, wait] = useState(false);
  async function load() {
    if (busy) return;
    wait(true);
    try {
      await checkStore(storeId);
      const [store, tables] = await Promise.all([
        supabase.from("tenants").select("slug").eq("id", storeId).single(),
        supabase
          .from("mesas")
          .select("numero,qr_token")
          .eq("tenant_id", storeId)
          .eq("ativa", true)
          .order("numero"),
      ]);
      if (!store.data?.slug || tables.error)
        throw Error("Não foi possível carregar os códigos.");
      const slug = encodeURIComponent(store.data.slug);
      const rows = tables.data
        .filter((t) => t.qr_token)
        .map((t) => {
          const url =
            "https://wedelivery.site/cardapio/" +
            slug +
            "?mesa=" +
            encodeURIComponent(t.qr_token);
          const qr = qrCode(0, "M");
          qr.addData(url);
          qr.make();
          return { numero: Number(t.numero), url, svg: qr.createSvgTag(4, 16) };
        });
      if (!rows.length) throw Error("Não há mesas ativas com QR Code.");
      set(rows);
    } catch (e) {
      Alert.alert("Mesas", (e as Error).message);
    } finally {
      wait(false);
    }
  }
  function print(rows: Card[]) {
    const html =
      '<html><meta charset="utf-8"><body style="text-align:center">' +
      rows
        .map(
          (r) =>
            '<section style="display:inline-block;break-inside:avoid;padding:18px"><h2>Mesa ' +
            r.numero +
            "</h2>" +
            r.svg +
            "<p>Escaneie para fazer o pedido</p></section>",
        )
        .join("") +
      "</body></html>";
    void Print.printAsync({ html }).catch(() =>
      Alert.alert("Não foi possível imprimir."),
    );
  }
  return (
    <>
      <Button
        disabled={busy}
        secondary
        title="QR Codes das mesas"
        onPress={load}
      />
      <Modal visible={cards.length > 0} onRequestClose={() => set([])}>
        <SafeAreaView style={s.flex}>
          <Button title="Voltar" secondary onPress={() => set([])} />
          <ScrollView contentContainerStyle={s.content}>
            <Button title="Imprimir todos" onPress={() => print(cards)} />
            {cards.map((r) => (
              <View style={s.card} key={r.url}>
                <Text style={s.title}>Mesa {r.numero}</Text>
                <SvgXml xml={r.svg} width="100%" height={220} />
                <Button title="Imprimir" onPress={() => print([r])} />
                <Button
                  secondary
                  title="Copiar link"
                  onPress={() =>
                    void Clipboard.setStringAsync(r.url)
                      .then(() => Alert.alert("Link copiado"))
                      .catch(() => Alert.alert("Não foi possível copiar."))
                  }
                />
              </View>
            ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}
