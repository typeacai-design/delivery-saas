import Sales from '../sales'
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ loja?: string }>
}) {
  const { loja } = await searchParams
  return <Sales key={loja} initialShop={loja} mode="orders" />
}
