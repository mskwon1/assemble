import foxLogo from '../../assets/brand/fox-logo.png'

export function Brand() {
  return (
    <>
      <img alt="" className="app-brand-mark" height={40} src={foxLogo} width={40} />
      <span className="app-brand-name">하면하지</span>
    </>
  )
}
