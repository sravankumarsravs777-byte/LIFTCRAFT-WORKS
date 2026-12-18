import { isCmsVideoUrl, safeCmsUrl, youtubeVideoId } from '../src/utils/cms-media';

describe('CMS media URLs', () => {
  it('accepts supported YouTube formats', () => {
    const id = 'dQw4w9WgXcQ';
    expect(youtubeVideoId(`https://youtu.be/${id}`)).toBe(id);
    expect(youtubeVideoId(`https://www.youtube.com/watch?v=${id}&t=10`)).toBe(id);
    expect(youtubeVideoId(`https://www.youtube.com/shorts/${id}`)).toBe(id);
    expect(youtubeVideoId(`https://www.youtube-nocookie.com/embed/${id}`)).toBe(id);
  });
  it('rejects unsafe URL schemes and untrusted embeds', () => {
    for (const url of ['javascript:alert(1)', 'data:text/html,test', '//evil.example', 'http://example.org/a', 'https://user:pw@example.org']) {
      expect(safeCmsUrl(url)).toBeUndefined();
    }
    expect(youtubeVideoId('https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ')).toBeUndefined();
    expect(youtubeVideoId('https://youtu.be/notvalid')).toBeUndefined();
  });
  it('allows public media and secure MP4/WebM links', () => {
    expect(safeCmsUrl('/images/hero-elevator.jpg')).toBe('/images/hero-elevator.jpg');
    expect(isCmsVideoUrl('https://cdn.example.org/project.mp4?token=abc')).toBe(true);
    expect(isCmsVideoUrl('/api/v1/media/public/reference')).toBe(true);
    expect(isCmsVideoUrl('https://example.org/photo.jpg')).toBe(false);
  });
});
