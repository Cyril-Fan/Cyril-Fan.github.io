/** Empty override follows Academic. A cleared fixed page stays intentionally empty. */
export function profileInterests(profile: {interests?: string; hideInterests?: boolean}, academic: {interests?: {title:string}[]}) {
  if (profile.hideInterests) return []
  return profile.interests?.trim()
    ? profile.interests.split('\n').map(item => item.trim()).filter(Boolean)
    : (academic.interests || []).map(item => item.title).filter(Boolean)
}
