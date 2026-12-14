import { useState, useEffect, useRef } from "react";
import {
  Alert,
  View,
  TextInput,
  ScrollView,
  Modal,
  Pressable,
  Image,
  Linking,
} from "react-native";
import { Headset, Bell } from "lucide-react-native";
import * as Picker from "expo-image-picker";
import { Text, Button, s } from "./ui";
import { webRequest } from "./web-api";
import {
  areas,
  afetados,
  categorias,
  finalizado,
  statusChamado,
  limiteBytesImagens,
  limiteImagens,
  type Chamado,
} from "./chamados";
import { NOME_FUNCAO } from "./equipe";
import { buscarAtalhos, type ResultadoBusca } from "./busca-painel";
type Props = { storeId: string };
function useAction() {
  const [busy, set] = useState(false),
    lock = useRef(false);
  async function run(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    set(true);
    try {
      await fn();
    } catch (e) {
      Alert.alert("We Delivery", (e as Error).message);
    } finally {
      lock.current = false;
      set(false);
    }
  }
  return { busy, run };
}
function confirm(title: string, go: () => void) {
  Alert.alert(title, undefined, [
    { text: "Voltar", style: "cancel" },
    { text: "Confirmar", onPress: go },
  ]);
}
function options(
  labels: Record<string, string> | string[],
  selected: string,
  change: (id: string) => void,
) {
  const pairs = Array.isArray(labels)
    ? labels.map((x) => [x, x])
    : Object.entries(labels);
  return (
    <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
      {pairs.map(([id, label]) => (
        <Pressable
          accessibilityRole="radio"
          accessibilityState={{ checked: id === selected }}
          key={id}
          onPress={() => change(id)}
          style={{
            padding: 12,
            borderRadius: 12,
            backgroundColor: id === selected ? "#087c36" : "#e6f5eb",
          }}
        >
          <Text style={{ color: id === selected ? "white" : "#087c36" }}>
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
type Member = {
  id: string;
  nome: string;
  telefone: string;
  ativo: boolean;
  role: keyof typeof NOME_FUNCAO;
};
const blank = { nome: "", celular: "", senha: "", funcao: "kitchen" };
export function Team({ storeId }: Props) {
  const [rows, list] = useState<Member[]>([]),
    [mode, setMode] = useState(""),
    [id, edit] = useState(""),
    [form, set] = useState(blank),
    { busy, run } = useAction();
  const path = "/api/equipe",
    config = path + "/configuracao";
  async function load() {
    const [a, b] = await Promise.all([
      webRequest(storeId, path, "GET"),
      webRequest(storeId, config, "GET"),
    ]);
    list(a.equipe);
    setMode(b.distribuicao);
  }
  useEffect(() => {
    void run(load);
  }, [storeId]);
  function save(url: string, method: string, body?: unknown) {
    void run(async () => {
      await webRequest(storeId, url, method, body);
      edit("");
      set(blank);
      await load();
    });
  }
  return (
    <ScrollView contentContainerStyle={s.content}>
      <Text style={s.title}>Equipe</Text>
      <Text style={s.label}>Distribuição de entregas</Text>
      {options(
        {
          motoboys_escolhem: "Motoboys escolhem",
          lojista_escolhe: "Lojista escolhe",
          automatico: "Automático, por ordem",
        },
        mode,
        (x) => save(config, "POST", { distribuicao: x }),
      )}
      <View style={s.card}>
        <Text style={s.cardTitle}>{id ? "Editar acesso" : "Novo acesso"}</Text>
        <TextInput
          style={s.input}
          placeholder="Nome"
          value={form.nome}
          onChangeText={(nome) => set({ ...form, nome })}
        />
        {!id && (
          <TextInput
            style={s.input}
            keyboardType="phone-pad"
            placeholder="Celular com DDD"
            value={form.celular}
            onChangeText={(celular) => set({ ...form, celular })}
          />
        )}
        <TextInput
          style={s.input}
          secureTextEntry
          placeholder={id ? "Nova senha (opcional)" : "Senha"}
          value={form.senha}
          onChangeText={(senha) => set({ ...form, senha })}
        />
        {options(NOME_FUNCAO, form.funcao, (funcao) =>
          set({ ...form, funcao }),
        )}
        <Button
          disabled={busy || !form.nome.trim()}
          title="Salvar acesso"
          onPress={() =>
            id
              ? save(path + "/" + id, "PATCH", {
                  nome: form.nome,
                  funcao: form.funcao,
                  ...(form.senha ? { senha: form.senha } : {}),
                })
              : save(path, "POST", form)
          }
        />
        {(id && (
          <Button
            secondary
            title="Cancelar edição"
            onPress={() => {
              edit("");
              set(blank);
            }}
          />
        )) ||
          null}
      </View>
      {rows.map((m) => (
        <View key={m.id} style={s.card}>
          <Text>
            {m.nome} · {NOME_FUNCAO[m.role]} · {m.telefone}
          </Text>
          <Button
            secondary
            title="Editar"
            onPress={() => {
              edit(m.id);
              set({ ...blank, nome: m.nome, funcao: m.role });
            }}
          />
          <Button
            secondary
            disabled={busy}
            title={m.ativo ? "Desativar" : "Ativar"}
            onPress={() =>
              confirm("Alterar acesso de " + m.nome + "?", () =>
                save(path + "/" + m.id, "PATCH", { ativo: !m.ativo }),
              )
            }
          />
          <Button
            secondary
            disabled={busy}
            title="Remover"
            onPress={() =>
              confirm("Remover " + m.nome + " da loja?", () =>
                save(path + "/" + m.id, "DELETE"),
              )
            }
          />
        </View>
      ))}
      <Button secondary title="Atualizar" onPress={() => run(load)} />
    </ScrollView>
  );
}
export function Support({ storeId }: Props) {
  const [rows, list] = useState<Chamado[]>([]),
    [ticket, open] = useState<Chamado>(),
    [newForm, create] = useState(false),
    [closed, filter] = useState(false),
    [category, choose] = useState("bug"),
    [area, select] = useState<keyof typeof areas>("Painel do lojista"),
    [aba, step] = useState(""),
    [who, person] = useState(""),
    [message, write] = useState(""),
    [images, attach] = useState<string[]>([]),
    { run, busy } = useAction();
  const path = "/api/tickets";
  async function load() {
    list((await webRequest(storeId, path, "GET")).tickets);
  }
  useEffect(() => {
    void run(load);
  }, [storeId]);
  async function detail(id: string) {
    open(
      (await webRequest(storeId, path + "?id=" + encodeURIComponent(id), "GET"))
        .chamado,
    );
  }
  function reset() {
    open(undefined);
    create(false);
    write("");
    step("");
    person("");
    attach([]);
  }
  function send(status?: string) {
    void run(async () => {
      if (ticket)
        await webRequest(storeId, path, "PATCH", {
          id: ticket.id,
          ...(status ? { status } : { mensagem: message }),
        });
      else
        await webRequest(storeId, path, "POST", {
          categoria: category,
          area,
          aba,
          afetado: who,
          descricao: message,
          imagens: images,
        });
      reset();
      filter(Boolean(status));
      await load();
      if (ticket && !status) await detail(ticket.id);
    });
  }
  async function pick() {
    const r = await Picker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      selectionLimit: limiteImagens,
      base64: true,
      quality: 0.8,
    });
    if (r.canceled) return;
    const files = r.assets.map((a) => a.base64 || "");
    if (
      files.length > limiteImagens ||
      files.some((x) => !x.startsWith("/9j/")) ||
      files.reduce((n, x) => n + (x.length * 3) / 4, 0) > limiteBytesImagens
    )
      throw Error("Selecione até 3 imagens com até 2 MB no total.");
    attach(files.map((x) => "data:image/jpeg;base64," + x));
  }
  return (
    <ScrollView contentContainerStyle={s.content}>
      <Text style={s.title}>Suporte</Text>
      {!ticket && !newForm ? (
        <>
          <Button title="Abrir novo chamado" onPress={() => create(true)} />
          {options(
            ["Abertos", "Finalizados"],
            closed ? "Finalizados" : "Abertos",
            (x) => filter(x === "Finalizados"),
          )}
          {rows
            .filter((t) => finalizado(t.status) === closed)
            .map((t) => (
              <Button
                secondary
                key={t.id}
                title={t.assunto + " · " + statusChamado[t.status]}
                onPress={() => run(() => detail(t.id))}
              />
            ))}
          <Button secondary title="Atualizar" onPress={() => run(load)} />
        </>
      ) : (
        <>
          {ticket ? (
            <>
              <Text style={s.cardTitle}>{ticket.assunto}</Text>
              <Text>{ticket.descricao}</Text>
              {ticket.conversa?.length ? (
                ticket.conversa.map((m, i) => (
                  <Text key={i}>
                    {m.admin ? "Suporte" : "Você"} · {m.texto}
                  </Text>
                ))
              ) : (
                <Text>{ticket.resposta_admin}</Text>
              )}
            </>
          ) : (
            <>
              {options(categorias, category, choose)}
              {options(Object.keys(areas), area, (x) => {
                select(x as keyof typeof areas);
                step("");
              })}
              {options(areas[area], aba, step)}
              {category === "bug" && options(afetados, who, person)}
              <Button
                title="Anexar imagens"
                disabled={busy}
                onPress={() => run(pick)}
              />
              <Text>Até 3 imagens, 2 MB no total</Text>
              {images.length > 0 && (
                <Button
                  secondary
                  title="Remover anexos"
                  onPress={() => attach([])}
                />
              )}
            </>
          )}
          {(ticket?.imagens || images).map((uri, i) => (
            <Image
              key={i}
              resizeMode="contain"
              style={{ width: "100%", height: 180 }}
              source={{ uri }}
            />
          ))}
          {(!ticket || !finalizado(ticket.status)) && (
            <>
              <TextInput
                multiline
                maxLength={4000}
                style={s.input}
                value={message}
                onChangeText={write}
                placeholder={ticket ? "Resposta" : "Descreva o que aconteceu"}
              />
              <Button
                disabled={
                  busy ||
                  !message.trim() ||
                  (!ticket && (!aba || (category === "bug" && !who)))
                }
                title={ticket ? "Responder" : "Enviar chamado"}
                onPress={() => send()}
              />
              {ticket &&
                ["fechado", "cancelado"].map((status, i) => (
                  <Button
                    key={status}
                    disabled={busy}
                    secondary
                    title={i ? "Cancelar chamado" : "Encerrar chamado"}
                    onPress={() =>
                      confirm(
                        i ? "Cancelar chamado?" : "Encerrar chamado?",
                        () => send(status),
                      )
                    }
                  />
                ))}
            </>
          )}
          <Button secondary disabled={busy} title="Voltar" onPress={reset} />
        </>
      )}
    </ScrollView>
  );
}
type Aviso = {
  id: string;
  titulo: string;
  mensagem: string;
  lida: boolean;
  link_url?: string;
};
export function Toolbar({
  storeId,
  navigate,
}: Props & { navigate: (path: string) => boolean }) {
  const [page, setPage] = useState(""),
    [notices, list] = useState<Aviso[]>([]),
    [expanded, expand] = useState(""),
    [q, search] = useState(""),
    [results, show] = useState<ResultadoBusca[]>([]),
    [error, warn] = useState(""),
    { run, busy } = useAction();
  const path = "/api/notificacoes",
    count = notices.filter((n) => !n.lida).length;
  const seq = useRef(0);
  async function load() {
    const id = ++seq.current;
    const data = await webRequest(storeId, path, "GET");
    if (seq.current === id) list(data.notificacoes);
  }
  useEffect(() => {
    const tick = () => load().catch(() => {});
    tick();
    const timer = setInterval(tick, 60000);
    return () => {
      clearInterval(timer);
      seq.current++;
    };
  }, [storeId]);
  useEffect(() => {
    const ctrl = new AbortController();
    const term = q.trim();
    show([]);
    warn("");
    if (!term) return;
    const timer = setTimeout(async () => {
      try {
        const data = await webRequest(
          storeId,
          "/api/busca-painel?q=" + encodeURIComponent(term),
          "GET",
          undefined,
          ctrl.signal,
        );
        if (!ctrl.signal.aborted) {
          show(data.resultados);
          if (data.incompleta) warn("Resultados parciais");
        }
      } catch {
        if (!ctrl.signal.aborted)
          warn("Busca indisponível. Mostrando atalhos.");
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q]);
  function close() {
    setPage("");
    search("");
    expand("");
  }
  function link(href: string) {
    void run(async () => {
      const u = new URL(href, "https://wedelivery.site");
      if (u.origin !== "https://wedelivery.site")
        throw Error("Link externo indisponível.");
      if (!navigate(u.pathname + u.search)) await Linking.openURL(u.href);
      close();
    });
  }
  function read(n?: Aviso) {
    if (n) {
      expand(expanded === n.id ? "" : n.id);
      if (n.lida) return;
    }
    void run(async () => {
      await webRequest(
        storeId,
        path,
        "POST",
        n ? { ids: [n.id] } : { todas: true },
      );
      await load();
    });
  }
  return (
    <View
      style={{
        flexDirection: "row",
        paddingHorizontal: 12,
        paddingVertical: 10,
        gap: 8,
        alignItems: "center",
        backgroundColor: "white",
      }}
    >
      <Pressable
        accessibilityRole="button"
        style={{
          flex: 1,
          backgroundColor: "#f4f7f5",
          padding: 10,
          borderRadius: 12,
        }}
        onPress={() => setPage("Buscar")}
      >
        <Text>Buscar no painel</Text>
      </Pressable>
      <Pressable
        accessibilityLabel="Suporte"
        style={{ padding: 9 }}
        onPress={() => setPage("Suporte")}
      >
        <Headset size={18} />
      </Pressable>
      <Pressable
        accessibilityLabel={"Avisos, " + count + " não lidos"}
        style={{ padding: 9, flexDirection: "row" }}
        onPress={() => {
          setPage("Avisos");
          void run(load);
        }}
      >
        <Bell size={18} />
        {count > 0 && <Text> {count}</Text>}
      </Pressable>
      <Modal visible={!!page} onRequestClose={close} animationType="slide">
        <View style={{ flex: 1, paddingTop: 24 }}>
          <Button title="Voltar" secondary onPress={close} />
          {page === "Suporte" ? (
            <Support storeId={storeId} />
          ) : (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={s.content}
            >
              <Text style={s.title}>{page}</Text>
              {page === "Buscar" ? (
                <>
                  <TextInput
                    autoFocus
                    style={s.input}
                    placeholder="Pedido, telefone, cliente ou função"
                    value={q}
                    maxLength={80} onChangeText={search}
                  />
                  {(error && <Text>{error}</Text>) || null}
                  {[...results, ...buscarAtalhos(q.trim())].map((r, i) => (
                    <Button
                      secondary
                      key={i}
                      title={[r.titulo, r.detalhe].filter(Boolean).join(" · ")}
                      onPress={() => link(r.href)}
                    />
                  ))}
                </>
              ) : (
                <>
                  <Button
                    secondary
                    disabled={busy || !count}
                    title="Marcar todos como lidos"
                    onPress={() => read()}
                  />
                  {notices.map((n) => (
                    <View style={s.card} key={n.id}>
                      <Button
                        secondary
                        title={(n.lida ? "" : "● ") + n.titulo}
                        onPress={() => read(n)}
                      />
                      {expanded === n.id && (
                        <>
                          <Text>{n.mensagem}</Text>
                          {!!n.link_url && (
                            <Button
                              title="Abrir"
                              onPress={() => link(n.link_url!)}
                            />
                          )}
                        </>
                      )}
                    </View>
                  ))}
                </>
              )}
            </ScrollView>
          )}
        </View>
      </Modal>
    </View>
  );
}
export function Retro({ storeId }: Props) {
  const { busy, run } = useAction();
  return (
    <Button
      disabled={busy}
      secondary
      title="Rodar retroativo"
      onPress={() =>
        confirm("Creditar cashback nos pedidos pagos anteriores?", () =>
          run(async () => {
            const r = await webRequest(
              storeId,
              "/api/cashback/retroativo",
              "POST",
              {},
            );
            Alert.alert(
              "Cashback",
              r.pedidos + " pedidos · " + r.clientes + " clientes",
            );
          }),
        )
      }
    />
  );
}
export function EditClient({
  storeId,
  row,
  reload,
}: Props & { row: Record<string, string>; reload: () => void }) {
  const [editing, edit] = useState(false),
    [data, set] = useState<Record<string, string>>({}),
    { busy, run } = useAction();
  const fields = {
    nome: "Nome",
    telefone: "Telefone",
    endereco: "Endereço",
    bairro: "Bairro",
    data_nascimento: "Aniversário (AAAA-MM-DD)",
  };
  return editing ? (
    <>
      {Object.entries(fields).map(([k, v]) => (
        <TextInput
          key={k}
          accessibilityLabel={v}
          placeholder={v}
          style={s.input}
          value={data[k]}
          onChangeText={(value) => set({ ...data, [k]: value })}
        />
      ))}
      <Button
        disabled={busy}
        title="Salvar cliente"
        onPress={() =>
          run(async () => {
            await webRequest(storeId, "/api/clientes/" + row.id, "PATCH", data);
            edit(false);
            reload();
          })
        }
      />
      <Button secondary title="Cancelar" onPress={() => edit(false)} />
    </>
  ) : (
    <Button
      secondary
      title="Editar cliente"
      onPress={() => {
        set(
          Object.fromEntries(Object.keys(fields).map((k) => [k, row[k] || ""])),
        );
        edit(true);
      }}
    />
  );
}
