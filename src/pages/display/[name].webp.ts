import sharp from 'sharp'
import type { APIRoute } from 'astro'
import { avatarSizes, photoSizes } from '../../lib/profile-images'

export const getStaticPaths = () => [...avatarSizes, ...photoSizes].map(
  ({ name, file, width }) => ({ params: { name }, props: { file, width } })
)

export const GET: APIRoute = async ({props}) => {
  const image = await sharp(props.file).rotate().resize(props.width).webp({lossless:true}).toBuffer()
  return new Response(new Uint8Array(image), {headers:{'Content-Type':'image/webp'}})
}
