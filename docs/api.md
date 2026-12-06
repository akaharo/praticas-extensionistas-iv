# API do Conserta Bairro

A base dos endpoints é `https://<referência>.supabase.co/rest/v1/rpc`. Envie a chave pública no cabeçalho `apikey`. Nas operações de conta, envie também `Authorization: Bearer <token da sessão>`. Os parâmetros de POST são JSON. O cadastro, a confirmação de e-mail e o login passam pelo Supabase Auth, em `/auth/v1`.

| Método e recurso | Quem pode usar | Parâmetros |
| --- | --- | --- |
| GET `list_requests` | Público | Nenhum. Lista os 100 pedidos públicos mais recentes. |
| GET `my_requests` | Conta autenticada | Nenhum. Lista pedidos em que a conta é morador ou voluntário. |
| POST `create_request` | Conta autenticada | `p_title`, `p_category`, `p_district`, `p_description`, `p_contact` opcional. Retorna o UUID. |
| POST `transition_request` | Conta autenticada e autorizada para a etapa | `p_id`, `p_action` e, para `schedule`, `p_place` e `p_scheduled_at` (ISO 8601 com fuso). |
| POST `report_request` | Conta autenticada | `p_id`, `p_reason`. |
| GET `is_moderator` | Conta autenticada | Nenhum. Retorna um booleano. |
| GET `list_reports` | Moderador | Nenhum. Retorna denúncias pendentes agrupadas por pedido. |
| POST `moderate_request` | Moderador | `p_id`, `p_hide` (booleano). Encerra a análise e oculta o pedido quando verdadeiro. |

As categorias do pedido são Eletroportáteis, Móveis, Roupas, Bicicletas e Outros. O morador pode cancelar pedidos em aberto, aceitos ou combinados. Qualquer conta pode oferecer ajuda num pedido aberto de outra pessoa. Só o voluntário que o aceitou pode combinar ou remarcar o encontro. Os dois participantes podem marcar um pedido combinado como concluído.

```sh
curl -H "apikey: $SUPABASE_PUBLISHABLE_KEY" "$SUPABASE_URL/rest/v1/rpc/list_requests"
```

Em caso de disputa por um aceite ou de ação sobre situação incompatível, a API devolve HTTP 409. Uma operação restrita exige sessão e permissão. Parâmetros fora dos limites são rejeitados pelo PostgreSQL. A migração e o teste transacional estão em [supabase](../supabase/).

## Exemplo de um pedido

O corpo JSON abaixo é um exemplo de `POST /rest/v1/rpc/create_request` com uma conta autenticada.

```json
{
  "p_title": "Cadeira com pé solto",
  "p_category": "Móveis",
  "p_district": "Centro",
  "p_description": "Uma das pernas ficou bamba.",
  "p_contact": null
}
```

A resposta é o UUID do pedido, em JSON. Depois da gravação, `GET /rest/v1/rpc/list_requests` retorna uma lista com itens como o do exemplo abaixo.

```json
{
  "id": "26be536c-692a-48b2-9dd0-de77a5038eaf",
  "title": "Cadeira com pé solto",
  "category": "Móveis",
  "district": "Centro",
  "description": "Uma das pernas ficou bamba.",
  "status": "aberto",
  "created_at": "2026-12-06T19:00:00+00:00"
}
```

O identificador pode ser usado como `p_id` em `transition_request`. Quando um voluntário chama a função com `p_action` igual a `accept`, o pedido passa de `aberto` para `aceito`. Uma nova leitura mostra a mudança.
