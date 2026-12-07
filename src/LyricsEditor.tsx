import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import type { JSONContent } from '@tiptap/react'
import { useState } from 'react'

type Props = {
  text: string
  rich: JSONContent | null
  onSave: (text: string, rich: JSONContent) => void
  onCancel: () => void
  onReset?: () => void
}

export function LyricsEditor({ text, rich, onSave, onCancel, onReset }: Props) {
  const [error, setError] = useState('')
  const initial = rich ?? {
    type: 'doc',
    content: text.split('\n').map(line => ({
      type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [],
    })),
  }
  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: false, bulletList: false, orderedList: false, blockquote: false, codeBlock: false, horizontalRule: false, link: { openOnClick: false } })],
    content: initial,
    editorProps: { attributes: { 'aria-label': 'Текст песни', role: 'textbox', 'aria-multiline': 'true' } },
  })
  if (!editor) return null

  return <form onSubmit={event => {
    event.preventDefault()
    const plain = editor.getText({ blockSeparator: '\n' })
    if (plain.length > 80000) { setError('Текст должен быть не длиннее 80 000 символов.'); return }
    onSave(plain, editor.getJSON())
  }}>
    <div className="editorToolbar">
      <button type="button" className="quiet" aria-label="Жирный" onMouseDown={event => event.preventDefault()} onClick={() => editor.chain().focus().toggleBold().run()}><b>Ж</b></button>
      <button type="button" className="quiet" aria-label="Курсив" onMouseDown={event => event.preventDefault()} onClick={() => editor.chain().focus().toggleItalic().run()}><i>К</i></button>
      <button type="button" className="quiet" onMouseDown={event => event.preventDefault()} onClick={() => {
        const value = window.prompt('Адрес ссылки', editor.getAttributes('link').href || 'https://')
        if (value === null) return
        if (!value.trim()) { editor.chain().focus().extendMarkRange('link').unsetLink().run(); return }
        try {
          const url = new URL(value)
          if (!['https:', 'http:'].includes(url.protocol)) throw new Error()
          editor.chain().focus().extendMarkRange('link').setLink({ href: url.href }).run()
        } catch { setError('Введи ссылку, начинающуюся с https:// или http://') }
      }}>Ссылка</button>
    </div>
    <p className="editorHint">Выдели текст и выбери форматирование. Сохранится на этом устройстве.</p>
    <EditorContent editor={editor} />
    {error && <p role="alert" className="error">{error}</p>}
    <div className="editActions"><button className="primary">Сохранить</button>
      <button type="button" className="quiet" onClick={onCancel}>Отмена</button>
      {onReset && <button type="button" className="quiet" onClick={onReset}>Вернуть исходный</button>}
    </div>
  </form>
}

export function RichLyrics({ content }: { content: JSONContent }) {
  const editor = useEditor({ extensions: [StarterKit.configure({ link: { openOnClick: true, HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' } } })], content, editable: false })
  return <div className="lyrics richLyrics"><EditorContent editor={editor} /></div>
}
