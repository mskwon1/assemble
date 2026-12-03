import { useEffect, useRef, useState } from 'react'

type AvatarProps = {
  readonly name: string
  readonly initialCount?: 1 | 2
  readonly src?: string
}

export function Avatar({ name, src, initialCount = 2 }: AvatarProps) {
  const [imageFailed, setImageFailed] = useState(false)
  const imageRef = useRef<HTMLImageElement>(null)
  const previousSrc = useRef(src)
  const initials = Array.from(name).slice(0, initialCount).join('')

  useEffect(() => {
    if (previousSrc.current !== src) {
      previousSrc.current = src
      setImageFailed(false)
    }
  }, [src])

  useEffect(() => {
    const image = imageRef.current
    if (src && image?.complete && image.naturalWidth === 0) setImageFailed(true)
  }, [src])

  if (src && !imageFailed) {
    return (
      <img
        alt={`${name} 프로필`}
        className="avatar"
        onError={() => setImageFailed(true)}
        ref={imageRef}
        src={src}
      />
    )
  }

  return <span aria-label={`${name} 프로필`} className="avatar" role="img">{initials}</span>
}
