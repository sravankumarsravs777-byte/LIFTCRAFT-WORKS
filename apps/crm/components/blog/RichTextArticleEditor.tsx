'use client';

import React, { useEffect, useState } from 'react';
import { MediaFolder } from '@lcw/shared';
import CharacterCount from '@tiptap/extension-character-count';
import ImageExtension from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import TextAlign from '@tiptap/extension-text-align';
import { EditorContent, mergeAttributes, Node, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { getApiBaseUrl, getStoredTokens } from '../../modules/api-client';
import { MediaAssetItem, MediaPickerModal } from './MediaPickerModal';

const ExtendedImage = ImageExtension.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: '100%',
        parseHTML: (el) => el.getAttribute('data-width') || el.style.width || '100%',
        renderHTML: (attrs) => {
          const w = attrs.width || '100%';
          return {
            'data-width': w,
            style: `width: ${w}; height: auto;`,
          };
        },
      },
      align: {
        default: 'center',
        parseHTML: (el) => el.getAttribute('data-align') || 'center',
        renderHTML: (attrs) => {
          const align = attrs.align || 'center';
          const cls =
            align === 'left'
              ? 'mr-auto ml-0 block rounded-xl'
              : align === 'right'
                ? 'ml-auto mr-0 block rounded-xl'
                : 'mx-auto block rounded-xl';
          return {
            'data-align': align,
            class: cls,
          };
        },
      },
    };
  },
});

const VideoBlockNode = Node.create({
  name: 'videoBlock',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      src: { default: '' },
      poster: { default: '' },
      caption: { default: '' },
    };
  },
  parseHTML() {
    return [
      {
        tag: 'figure[data-type="video"]',
        getAttrs: (dom) => {
          const el = dom as HTMLElement;
          const video = el.querySelector('video');
          const cap = el.querySelector('figcaption');
          return {
            src: video?.getAttribute('src') || '',
            poster: video?.getAttribute('poster') || '',
            caption: cap?.textContent || '',
          };
        },
      },
    ];
  },
  renderHTML({ HTMLAttributes }) {
    const src = HTMLAttributes.src || '';
    const poster = HTMLAttributes.poster || undefined;
    const caption = HTMLAttributes.caption || '';
    return [
      'figure',
      mergeAttributes({ 'data-type': 'video', class: 'my-6 overflow-hidden rounded-xl border border-slate-200 bg-lcw-navy p-2' }),
      [
        'video',
        mergeAttributes({
          src,
          ...(poster ? { poster } : {}),
          controls: 'true',
          preload: 'metadata',
          class: 'w-full rounded-lg',
        }),
      ],
      ...(caption
        ? [['figcaption', { class: 'mt-2 px-2 text-center text-xs text-slate-300' }, caption]]
        : []),
    ];
  },
});

interface RichTextArticleEditorProps {
  contentHtml: string;
  onChange: (next: {
    html: string;
    json: Record<string, unknown>;
    wordCount: number;
    charCount: number;
    readingTimeMinutes: number;
    missingAltCount: number;
  }) => void;
}

export function RichTextArticleEditor({
  contentHtml,
  onChange,
}: RichTextArticleEditorProps) {
  const [pickerMode, setPickerMode] = useState<'image' | 'video' | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('https://');
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [videoCaptionInput, setVideoCaptionInput] = useState('');
  const [selectedImageAttrs, setSelectedImageAttrs] = useState<{
    alt: string;
    title: string;
    width: string;
    align: string;
  } | null>(null);
  const [dropUploading, setDropUploading] = useState(false);

  const apiOrigin = getApiBaseUrl().replace(/\/api\/v1\/?$/, '');

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: { openOnClick: false, autolink: true },
      }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Placeholder.configure({
        placeholder:
          'Write clear engineering guidance with H2/H3 sections, bullet lists, tables, and captioned site photos...',
      }),
      CharacterCount,
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      ExtendedImage.configure({ inline: false, allowBase64: false }),
      VideoBlockNode,
    ],
    content: contentHtml || '<p></p>',
    editorProps: {
      attributes: {
        class:
          'prose-lcw min-h-[420px] max-w-none px-6 py-5 text-sm leading-7 text-lcw-navy focus:outline-none [&_h2]:mt-6 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-extrabold [&_h2]:text-lcw-navy [&_h3]:mt-4 [&_h3]:mb-1.5 [&_h3]:text-base [&_h3]:font-bold [&_h3]:text-lcw-navy [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_blockquote]:my-4 [&_blockquote]:border-l-4 [&_blockquote]:border-lcw-blue [&_blockquote]:bg-lcw-bg [&_blockquote]:py-2 [&_blockquote]:px-4 [&_blockquote]:italic [&_table]:my-4 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-slate-300 [&_th]:bg-lcw-bg [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:text-xs [&_td]:border [&_td]:border-slate-200 [&_td]:px-3 [&_td]:py-2 [&_td]:text-xs [&_pre]:my-4 [&_pre]:rounded-xl [&_pre]:bg-lcw-navy [&_pre]:p-4 [&_pre]:text-xs [&_pre]:text-white [&_a]:text-lcw-blue [&_a]:underline [&_hr]:my-6 [&_hr]:border-slate-200',
      },
      handleDrop: (_view, event, _slice, moved) => {
        if (moved) return false;
        const files = event.dataTransfer?.files;
        if (!files || files.length === 0) return false;
        const imgFile = Array.from(files).find((f) => f.type.startsWith('image/'));
        if (!imgFile) return false;
        event.preventDefault();
        uploadDroppedImage(imgFile);
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const html = ed.getHTML();
      const words = ed.storage.characterCount?.words?.() ?? 0;
      const chars = ed.storage.characterCount?.characters?.() ?? 0;
      let missingAlt = 0;
      ed.state.doc.descendants((node) => {
        if (node.type.name === 'image' && !String(node.attrs.alt || '').trim()) {
          missingAlt += 1;
        }
      });
      onChange({
        html,
        json: ed.getJSON() as Record<string, unknown>,
        wordCount: words,
        charCount: chars,
        readingTimeMinutes: Math.max(1, Math.ceil(words / 200)),
        missingAltCount: missingAlt,
      });
    },
    onSelectionUpdate: ({ editor: ed }) => {
      if (ed.isActive('image')) {
        const attrs = ed.getAttributes('image');
        setSelectedImageAttrs({
          alt: String(attrs.alt || ''),
          title: String(attrs.title || ''),
          width: String(attrs.width || '100%'),
          align: String(attrs.align || 'center'),
        });
      } else {
        setSelectedImageAttrs(null);
      }
    },
  });

  useEffect(() => {
    if (!editor) return;
    if (contentHtml && contentHtml !== editor.getHTML()) {
      editor.commands.setContent(contentHtml, { emitUpdate: false });
    }
  }, [contentHtml, editor]);

  async function uploadDroppedImage(file: File) {
    if (!editor) return;
    setDropUploading(true);
    try {
      const { accessToken } = getStoredTokens();
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', MediaFolder.BLOGS);
      fd.append('title', file.name.replace(/\.[^.]+$/, ''));
      const res = await fetch(`${getApiBaseUrl()}/media/upload`, {
        method: 'POST',
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        body: fd,
      });
      const json = await res.json();
      if (res.ok && json.data?.publicUrl) {
        const url = json.data.publicUrl.startsWith('/api/')
          ? `${apiOrigin}${json.data.publicUrl}`
          : json.data.publicUrl;
        editor
          .chain()
          .focus()
          .setImage({
            src: url,
            alt: file.name.replace(/\.[^.]+$/, ''),
          })
          .run();
      }
    } finally {
      setDropUploading(false);
    }
  }

  function resolveUrl(url: string) {
    return url.startsWith('/api/') ? `${apiOrigin}${url}` : url;
  }

  function handleInsertFromPicker(asset: MediaAssetItem) {
    if (!editor) return;
    const src = resolveUrl(asset.publicUrl);
    if (pickerMode === 'image') {
      editor
        .chain()
        .focus()
        .setImage({
          src,
          alt: asset.altText || asset.title,
          title: asset.caption || '',
        })
        .run();
    } else if (pickerMode === 'video') {
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'videoBlock',
          attrs: {
            src,
            caption: asset.caption || asset.title,
          },
        })
        .run();
    }
    setPickerMode(null);
  }

  function applyLink(e: React.FormEvent) {
    e.preventDefault();
    if (!editor) return;
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().unsetLink().run();
    } else if (/^(https?:\/\/|\/|#)/i.test(trimmed)) {
      editor.chain().focus().extendMarkRange('link').setLink({ href: trimmed }).run();
    }
    setLinkOpen(false);
  }

  function applyVideoUrl(e: React.FormEvent) {
    e.preventDefault();
    if (!editor) return;
    const trimmed = videoUrlInput.trim();
    if (!/^(https?:\/\/|\/)/i.test(trimmed)) return;
    editor
      .chain()
      .focus()
      .insertContent({
        type: 'videoBlock',
        attrs: {
          src: trimmed,
          caption: videoCaptionInput.trim(),
        },
      })
      .run();
    setVideoUrlInput('');
    setVideoCaptionInput('');
    setVideoModalOpen(false);
  }

  if (!editor) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-xs text-slate-400">
        Loading rich text article editor...
      </div>
    );
  }

  const wordCount = editor.storage.characterCount?.words?.() ?? 0;
  const charCount = editor.storage.characterCount?.characters?.() ?? 0;
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 200));

  const btnCls = (active: boolean) =>
    `rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
      active
        ? 'bg-lcw-navy text-white'
        : 'bg-white text-lcw-navy hover:bg-slate-100 border border-slate-200'
    }`;

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {/* Toolbar */}
      <div
        className="flex max-w-full flex-wrap items-center gap-1.5 overflow-x-auto border-b border-slate-200 bg-lcw-bg/80 px-4 py-2.5"
        role="toolbar"
        aria-label="Rich text formatting"
      >
        <button
          type="button"
          onClick={() => editor.chain().focus().setParagraph().run()}
          className={btnCls(editor.isActive('paragraph'))}
        >
          Paragraph
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          className={btnCls(editor.isActive('heading', { level: 2 }))}
        >
          H2
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          className={btnCls(editor.isActive('heading', { level: 3 }))}
        >
          H3
        </button>

        <span className="mx-1 h-5 w-px bg-slate-300" />

        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={btnCls(editor.isActive('bold'))}
        >
          Bold
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={btnCls(editor.isActive('italic'))}
        >
          Italic
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          className={btnCls(editor.isActive('underline'))}
        >
          Underline
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleStrike().run()}
          className={btnCls(editor.isActive('strike'))}
        >
          Strike
        </button>

        <span className="mx-1 h-5 w-px bg-slate-300" />

        <button
          type="button"
          onClick={() => editor.chain().focus().setTextAlign('left').run()}
          className={btnCls(editor.isActive({ textAlign: 'left' }))}
        >
          Left
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().setTextAlign('center').run()}
          className={btnCls(editor.isActive({ textAlign: 'center' }))}
        >
          Center
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().setTextAlign('right').run()}
          className={btnCls(editor.isActive({ textAlign: 'right' }))}
        >
          Right
        </button>

        <span className="mx-1 h-5 w-px bg-slate-300" />

        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          className={btnCls(editor.isActive('bulletList'))}
        >
          Bullets
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          className={btnCls(editor.isActive('orderedList'))}
        >
          Numbered
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          className={btnCls(editor.isActive('blockquote'))}
        >
          Quote
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
          className={btnCls(editor.isActive('codeBlock'))}
        >
          Code
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
          className={btnCls(false)}
        >
          Divider
        </button>

        <span className="mx-1 h-5 w-px bg-slate-300" />

        <button
          type="button"
          onClick={() => {
            setLinkUrl(editor.getAttributes('link').href || 'https://');
            setLinkOpen(true);
          }}
          className={btnCls(editor.isActive('link'))}
        >
          Link
        </button>
        <button
          type="button"
          onClick={() =>
            editor
              .chain()
              .focus()
              .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
              .run()
          }
          className={btnCls(editor.isActive('table'))}
        >
          Table
        </button>
        <button
          type="button"
          onClick={() => setPickerMode('image')}
          className="rounded-lg bg-lcw-blue px-2.5 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
        >
          + Image
        </button>
        <button
          type="button"
          onClick={() => setPickerMode('video')}
          className={btnCls(false)}
        >
          + Video (Library)
        </button>
        <button
          type="button"
          onClick={() => setVideoModalOpen(true)}
          className={btnCls(false)}
        >
          + Video URL
        </button>

        <span className="mx-1 h-5 w-px bg-slate-300" />

        <button
          type="button"
          disabled={!editor.can().undo()}
          onClick={() => editor.chain().focus().undo().run()}
          className={btnCls(false)}
        >
          Undo
        </button>
        <button
          type="button"
          disabled={!editor.can().redo()}
          onClick={() => editor.chain().focus().redo().run()}
          className={btnCls(false)}
        >
          Redo
        </button>
      </div>

      {/* Table Context Toolbar */}
      {editor.isActive('table') && (
        <div
          className="flex max-w-full flex-wrap items-center gap-2 overflow-x-auto border-b border-slate-200 bg-lcw-light/50 px-4 py-2 text-xs"
          role="toolbar"
          aria-label="Table actions"
        >
          <span className="font-bold text-lcw-navy">Table Actions:</span>
          <button
            type="button"
            onClick={() => editor.chain().focus().addColumnAfter().run()}
            className="rounded bg-white px-2 py-1 font-semibold text-lcw-navy border border-slate-200"
          >
            + Column
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().addRowAfter().run()}
            className="rounded bg-white px-2 py-1 font-semibold text-lcw-navy border border-slate-200"
          >
            + Row
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().deleteRow().run()}
            className="rounded bg-white px-2 py-1 font-semibold text-slate-700 border border-slate-200"
          >
            Delete Row
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().deleteTable().run()}
            className="rounded bg-red-50 px-2 py-1 font-semibold text-red-700 border border-red-200"
          >
            Delete Table
          </button>
        </div>
      )}

      {/* Selected Image Controls */}
      {selectedImageAttrs && (
        <div
          className="flex max-w-full flex-wrap items-center gap-3 overflow-x-auto border-b border-slate-200 bg-blue-50/70 px-4 py-2 text-xs"
          role="toolbar"
          aria-label="Image settings"
        >
          <span className="font-bold text-lcw-navy">Image Settings:</span>
          <div className="flex items-center gap-1">
            {['50%', '75%', '100%'].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() =>
                  editor.chain().focus().updateAttributes('image', { width: w }).run()
                }
                className={`rounded px-2 py-0.5 font-semibold ${
                  selectedImageAttrs.width === w
                    ? 'bg-lcw-blue text-white'
                    : 'bg-white text-lcw-navy border border-slate-200'
                }`}
              >
                {w}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            {(['left', 'center', 'right'] as const).map((al) => (
              <button
                key={al}
                type="button"
                onClick={() =>
                  editor.chain().focus().updateAttributes('image', { align: al }).run()
                }
                className={`rounded px-2 py-0.5 font-semibold capitalize ${
                  selectedImageAttrs.align === al
                    ? 'bg-lcw-navy text-white'
                    : 'bg-white text-lcw-navy border border-slate-200'
                }`}
              >
                {al}
              </button>
            ))}
          </div>
          <input
            value={selectedImageAttrs.alt}
            onChange={(e) => {
              const val = e.target.value;
              setSelectedImageAttrs((s) => (s ? { ...s, alt: val } : s));
              editor.chain().focus().updateAttributes('image', { alt: val }).run();
            }}
            placeholder="Image alt text"
            className="w-full min-w-0 rounded border border-slate-300 bg-white px-2 py-1 text-xs sm:w-48"
          />
          <input
            value={selectedImageAttrs.title}
            onChange={(e) => {
              const val = e.target.value;
              setSelectedImageAttrs((s) => (s ? { ...s, title: val } : s));
              editor.chain().focus().updateAttributes('image', { title: val }).run();
            }}
            placeholder="Image caption"
            className="w-full min-w-0 rounded border border-slate-300 bg-white px-2 py-1 text-xs sm:w-48"
          />
        </div>
      )}

      {/* Editor Surface */}
      <div className="relative bg-white">
        {dropUploading && (
          <div className="bg-lcw-light px-4 py-1.5 text-xs font-semibold text-lcw-blue">
            Uploading dropped image to LCW Media Library...
          </div>
        )}
        <EditorContent editor={editor} />
      </div>

      {/* Footer Metrics */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-lcw-bg/60 px-4 py-2 text-[11px] font-medium text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span>
            Words: <strong className="text-lcw-navy">{wordCount}</strong>
          </span>
          <span>
            Characters: <strong className="text-lcw-navy">{charCount}</strong>
          </span>
          <span>
            Reading Time: <strong className="text-lcw-navy">{readingMinutes} min</strong>
          </span>
        </div>
        <span>Drag &amp; drop images directly into editor body &bull; H1 reserved for title</span>
      </div>

      {/* Link Prompt Modal */}
      {linkOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-lcw-navy/40 p-4">
          <form
            onSubmit={applyLink}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-3"
          >
            <h3 className="text-sm font-bold text-lcw-navy">Edit Hyperlink</h3>
            <input
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://liftcraftworks.in/services/passenger-elevators"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLinkOpen(false)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-lcw-blue px-4 py-1.5 text-xs font-bold text-white"
              >
                Apply Link
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Video URL Modal */}
      {videoModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-lcw-navy/40 p-4">
          <form
            onSubmit={applyVideoUrl}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl space-y-3"
          >
            <h3 className="text-sm font-bold text-lcw-navy">Embed Video Asset</h3>
            <input
              required
              value={videoUrlInput}
              onChange={(e) => setVideoUrlInput(e.target.value)}
              placeholder="Direct MP4/WebM URL (e.g. /api/v1/public/media/.../file)"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
            <input
              value={videoCaptionInput}
              onChange={(e) => setVideoCaptionInput(e.target.value)}
              placeholder="Video caption (optional)"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVideoModalOpen(false)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-lcw-blue px-4 py-1.5 text-xs font-bold text-white"
              >
                Embed Video
              </button>
            </div>
          </form>
        </div>
      )}

      <MediaPickerModal
        open={Boolean(pickerMode)}
        onClose={() => setPickerMode(null)}
        onSelect={handleInsertFromPicker}
        defaultFolder={MediaFolder.BLOGS}
        defaultMimeGroup={pickerMode === 'video' ? 'video' : 'image'}
        title={
          pickerMode === 'video'
            ? 'Insert Video from Media Library'
            : 'Insert Image into Article Body'
        }
      />
    </div>
  );
}
