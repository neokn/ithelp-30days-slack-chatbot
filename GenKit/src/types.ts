import { z } from 'genkit';

const PlainTextElementSchema = z.object({
  type: z.literal('plain_text'),
  /// The text for the block. Minimum length 1 and maximum length 3000 characters.
  text: z.string().min(1).max(3000).describe('Text content (1-3000 chars).'),
  /// Indicates whether emojis in a text field should be escaped into the colon emoji format.
  emoji: z.boolean().optional().describe('If true, emit emojis as :shortcodes:.'),
}).describe('Defines an object containing some text.');

/// Displays a larger-sized text block. A `header` is a plain-text block that displays in a larger, bold font. Use it to delineate between different groups of content in your app's surfaces.
const HeaderBlockSchema = z.object({
  type: z.literal('header'),
  /// Plain text content, limited to 150 characters.
  text: PlainTextElementSchema,
}).describe('header for prominent sections.');

/// Markdown element definition used in Slack block kit.
const MrkdwnElementSchema = z.object({
  type: z.literal('mrkdwn'),
  /// This field accepts any of the standard text formatting markup. The minimum length is 1 and maximum length is 3000 characters.
  text: z.string().min(1).max(3000).describe('Markdown content (1-3000 chars).'),
  /// When set to `false` (as is default) URLs will be auto-converted into links, conversation names will be link-ified, and certain mentions will be automatically parsed. Using a value of `true` will skip any preprocessing of this nature, although you can still include manual parsing strings
  verbatim: z.boolean().optional().describe('Disable Slack auto-formatting.'),
}).describe('Slack mrkdwn text is not normal markdown, it supports *bold*, _italic_, ~strike~, `code`, >quotes, <https://…|label> links, and entity mentions like <@U123>/<#C123> etc.');

const TextObjectSchema = z.union([
  PlainTextElementSchema,
  MrkdwnElementSchema,
]);

/// Displays text, possibly alongside block elements. A section can be used as a simple text block, in combination with text fields, or side-by-side with certain interactive elements.
const SectionBlockSchema = z.object({
  type: z.literal('section'),
  /// The text for the block, in the form of a TextObject. Minimum length for the `text` in this field is 1 and maximum length is 3000 characters.
  text: TextObjectSchema.optional().describe('Section body text (1-3000 chars).'),
  /// When true, renders the section text expanded by default.
  expand: z.boolean().optional().describe('Set true to prevent Slack from collapsing lengthy content.'),
}).describe('Slack section block mixing text and elements.');


/// A limited style object for styling rich text `text` elements.
const RichTextStyleableSchema = z.object({
  style: z.object({
    /// When `true`, boldens the text in this element. Defaults to `false`.
    bold: z.boolean().optional().describe('Request bold styling in Slack rich_text output.'),
    /// When `true`, the text is preformatted in an inline code style. Defaults to `false.`
    code: z.boolean().optional().describe('Render this span with inline code styling.'),
    /// When `true`, italicizes the text in this element. Defaults to `false`.
    italic: z.boolean().optional().describe('Request italic styling in Slack rich_text output.'),
    /// When `true`, strikes through the text in this element. Defaults to `false`.
    strike: z.boolean().optional().describe('Render this span with strikethrough styling.'),
  }).optional(),
}).describe('Rich text style toggles; enable only one flag per span.');

/// For use in setting border style details on certain Rich Text elements.
const RichTextBorderableSchema = z.object({
  /// Whether to render a quote-block-like border on the inline side of the list. `0` renders no border while `1` renders a border.
  border: z.union([z.literal(0), z.literal(1)]).optional().describe('0 keeps default margin, 1 adds Slack quote-style border.'),
}).describe('Optional border styling metadata for rich_text lists.');

/// A hex color element for use in a rich text message.
const RichTextColorSchema = RichTextStyleableSchema.extend({
  type: z.literal('color'),
  /// Hex value for the color.
  value: z.string().describe('Six-digit hex color used to tint following elements.'),
}).describe('Payload for the rich_text `color` element.');

/// An emoji element for use in a rich text message.
const RichTextEmojiSchema = RichTextStyleableSchema.extend({
  type: z.literal('emoji'),
  /// Name of emoji, without colons or skin tones, e.g. `wave`
  name: z.string().describe('Slack emoji short name (no colons).'),
  /// Lowercase hexadecimal Unicode representation of a standard emoji (not for use with custom emoji).
  unicode: z.string().optional().describe('Lowercase hexadecimal Unicode for built-in emoji variants.'),
}).describe('Payload for the rich_text `emoji` element.');

/// A link element for use in a rich text message.
const RichTextLinkSchema = RichTextStyleableSchema.extend({
  type: z.literal('link'),
  /// The text to link.
  text: z.string().optional().describe('Optional label Slack shows instead of the raw URL.'),
  /// URL to link to.
  url: z.string().describe('Destination opened when the user clicks the link.'),
}).describe('Payload for the rich_text `link` element.');

/// A generic text element for use in a rich text message.
const RichTextTextSchema = RichTextStyleableSchema.extend({
  type: z.literal('text'),
  /// The text to render.
  text: z.string().describe('Plain-text span shown inside the rich_text block.'),
}).describe('Payload for the rich_text `text` element.');

/// A user mention element for use in a rich text message.
const RichTextUserMentionSchema = RichTextStyleableSchema.extend({
  type: z.literal('user'),
  /// The encoded user ID, e.g. U1234ABCD.
  user_id: z.string().describe('Slack user ID to mention in-line.'),
}).describe('Payload for the rich_text `user` mention element.');

const RichTextElementSchema = z.union([
  RichTextColorSchema,
  RichTextEmojiSchema,
  RichTextLinkSchema,
  RichTextTextSchema,
  RichTextUserMentionSchema,
]);

const RichTextSectionSchema = z.object({
  type: z.literal('rich_text_section'),
  elements: z.array(RichTextElementSchema),
});

/// A list block within a rich text field.
const RichTextListSchema = RichTextBorderableSchema.extend({
  type: z.literal('rich_text_list'),
  elements: z.array(RichTextSectionSchema),
  /// The type of list. Can be either `bullet` (the list points are all rendered the same way) or `ordered` (the list points increase numerically from 1).
  style: z.union([z.literal('bullet'), z.literal('ordered')]).describe('Choose bullet points or numbered ordering.'),
  /// The style of the list points. Can be a number from `0` (default) to `8`. Yields a different character or characters rendered as the list points. Also affected by the `style` property.
  indent: z.number().int().min(0).max(8).optional().describe('Indent preset Slack uses to vary glyph shapes (0-8).'),
}).describe('Slack rich text list block.');

/// Displays formatted, structured representation of text. It is also the output of the Slack client's WYSIWYG message composer, so all messages sent by end-users will have this format. Use this block to include user-defined formatted text in your Block Kit payload. While it is possible to format text with `mrkdwn`, `rich_text` is strongly preferred and allows greater flexibility.
const RichTextBlockSchema = z.object({
  type: z.literal('rich_text'),
  elements: z.array(RichTextListSchema),
}).describe('rich_text block emitted by Slack’s WYSIWYG composer.');

const KnownBlockSchema = z.union([
  HeaderBlockSchema,
  RichTextBlockSchema,
  SectionBlockSchema,
]);

/// Slack message with Block Kit formatting.
export const MessageContentsSchema = z.object({
  /// Text of the message. If used in conjunction with `blocks`, `text` will be used as fallback text for notifications only.
  text: z.string().describe('Fallback text Slack surfaces in push/email notifications.'),
  /// An array of structured Blocks.
  blocks: z.array(KnownBlockSchema).min(1).max(50).optional().describe('Structured Block Kit payload (up to 50 blocks).'),
}).describe('Slack chat.postMessage payload combining text and blocks.');

export type MessageContentsType = z.infer<typeof MessageContentsSchema>;
