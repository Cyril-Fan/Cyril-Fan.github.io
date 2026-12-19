import snapshot from '../../assets/friend-feeds.json'

export function GET(){
  return Response.json(snapshot)
}
