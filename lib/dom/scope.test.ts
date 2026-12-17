import { beforeEach, describe, expect, it } from 'vitest';
import {
  findPostContainers,
  isCommentArticle,
  isComposerDialog,
  isDirectPhotoUrl,
  isQualifyingPostModal,
  isTopLevelPostContainer,
  resolveElementScope,
  resolvePostContainer,
  resolveUrlScope,
} from './scope';

describe('scope detection', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  describe('resolveUrlScope', () => {
    it('classifies search routes as search even on posts, photos, and videos tabs', () => {
      const searchUrls = [
        'https://www.facebook.com/search',
        'https://www.facebook.com/search/',
        'https://www.facebook.com/search/posts/?q=spoiler',
        'https://www.facebook.com/search/photos/?q=cat',
        'https://www.facebook.com/search/videos/?q=trailer',
        'https://www.facebook.com/search/top/?q=news',
      ];
      for (const url of searchUrls) {
        expect(resolveUrlScope(url), url).toBe('search');
      }
    });

    it('classifies single-post permalinks as direct before generic groups', () => {
      const directUrls = [
        'https://www.facebook.com/groups/12345/posts/67890',
        'https://www.facebook.com/groups/12345/permalink/67890/',
        'https://www.facebook.com/somepage/posts/pfbid0123456',
        'https://www.facebook.com/MyPage/posts/my-headline-slug/12345',
        'https://www.facebook.com/permalink.php?story_fbid=111&id=222',
        'https://www.facebook.com/story.php?story_fbid=111&id=222',
        'https://www.facebook.com/photo?fbid=123',
        'https://www.facebook.com/photo.php?fbid=123',
        'https://www.facebook.com/share/p/abc123/',
        'https://www.facebook.com/share/v/xyz789/',
        'https://www.facebook.com/groups/12345/?multi_permalinks=999',
        'https://www.facebook.com/?pfbid=abc123',
      ];
      for (const url of directUrls) {
        expect(resolveUrlScope(url), url).toBe('direct');
      }
    });

    it('does not misclassify page or group gallery tabs as direct', () => {
      expect(resolveUrlScope('https://www.facebook.com/somepage/photos/')).toBeNull();
      expect(resolveUrlScope('https://www.facebook.com/somepage/videos/')).toBeNull();
      expect(resolveUrlScope('https://www.facebook.com/groups/12345/videos/')).toBe('groups');
    });

    it('classifies group feeds as groups and skips group admin moderation queues', () => {
      expect(resolveUrlScope('https://www.facebook.com/groups')).toBe('groups');
      expect(resolveUrlScope('https://www.facebook.com/groups/')).toBe('groups');
      expect(resolveUrlScope('https://www.facebook.com/groups/12345')).toBe('groups');
      expect(resolveUrlScope('https://www.facebook.com/groups/feed/')).toBe('groups');

      const adminQueues = [
        'https://www.facebook.com/groups/12345/pending',
        'https://www.facebook.com/groups/12345/reported/',
        'https://www.facebook.com/groups/12345/spam',
        'https://www.facebook.com/groups/12345/scheduled',
        'https://www.facebook.com/groups/12345/moderation',
        'https://www.facebook.com/groups/12345/member-reported',
        'https://www.facebook.com/groups/12345/admin_activities',
        'https://www.facebook.com/groups/12345/queue',
      ];
      for (const url of adminQueues) {
        expect(resolveUrlScope(url), url).toBeNull();
      }
    });

    it('classifies home routes as home and skips non-MVP routes', () => {
      for (const url of [
        'https://www.facebook.com/',
        'https://web.facebook.com/?sk=h_chr',
        'https://www.facebook.com/home.php',
        'https://www.facebook.com/feeds',
        'https://www.facebook.com/feeds/',
        'https://www.facebook.com/feeds/friends/',
      ]) {
        expect(resolveUrlScope(url), url).toBe('home');
      }

      for (const url of [
        'https://www.facebook.com/reel/12345',
        'https://www.facebook.com/reels/',
        'https://www.facebook.com/marketplace/item/123',
        'https://www.facebook.com/messages/t/123',
        'https://www.facebook.com/settings',
        'https://www.facebook.com/watch/?v=123',
        'https://www.facebook.com/notifications',
        'https://www.facebook.com/friends',
      ]) {
        expect(resolveUrlScope(url), url).toBeNull();
      }
    });
  });

  describe('post modal qualification and composer exclusion', () => {
    it('qualifies a tagged post modal even when a sticky comment textbox sits in the modal footer', () => {
      const dialog = document.createElement('div');
      dialog.setAttribute('role', 'dialog');

      const post = document.createElement('div');
      post.setAttribute('role', 'article');
      post.textContent = 'Tagged post spoiler';

      const footer = document.createElement('div');
      const commentBox = document.createElement('div');
      commentBox.setAttribute('contenteditable', 'true');
      commentBox.setAttribute('role', 'textbox');
      commentBox.setAttribute('aria-label', 'Write a comment...');
      footer.append(commentBox);

      dialog.append(post, footer);
      document.body.append(dialog);

      expect(isComposerDialog(dialog)).toBe(false);
      expect(isQualifyingPostModal(dialog)).toBe(true);
    });

    it('excludes Create Post and Edit Post composer dialogs even if quoting a shared post', () => {
      const createDialog = document.createElement('div');
      createDialog.setAttribute('role', 'dialog');
      createDialog.setAttribute('aria-label', 'Create post');
      const preview = document.createElement('div');
      preview.setAttribute('role', 'article');
      preview.textContent = 'Quoted post spoiler';
      const composerBox = document.createElement('div');
      composerBox.setAttribute('contenteditable', 'true');
      composerBox.setAttribute('role', 'textbox');
      composerBox.setAttribute('aria-label', "What's on your mind?");
      createDialog.append(composerBox, preview);

      const editDialog = document.createElement('div');
      editDialog.setAttribute('role', 'dialog');
      const heading = document.createElement('h2');
      heading.textContent = 'Edit post';
      const editArticle = document.createElement('div');
      editArticle.setAttribute('role', 'article');
      editDialog.append(heading, editArticle);

      const curlyDialog = document.createElement('div');
      curlyDialog.setAttribute('role', 'dialog');
      const curlyBox = document.createElement('div');
      curlyBox.setAttribute('contenteditable', 'true');
      curlyBox.setAttribute('role', 'textbox');
      curlyBox.setAttribute('aria-label', 'What\u2019s on your mind?');
      const curlyPreview = document.createElement('div');
      curlyPreview.setAttribute('role', 'article');
      curlyDialog.append(curlyBox, curlyPreview);

      expect(isComposerDialog(createDialog)).toBe(true);
      expect(isQualifyingPostModal(createDialog)).toBe(false);
      expect(isComposerDialog(editDialog)).toBe(true);
      expect(isQualifyingPostModal(editDialog)).toBe(false);
      expect(isComposerDialog(curlyDialog)).toBe(true);
      expect(isQualifyingPostModal(curlyDialog)).toBe(false);

      const idComposer = document.createElement('div');
      idComposer.setAttribute('role', 'dialog');
      const idHeading = document.createElement('h2');
      idHeading.textContent = 'Buat postingan';
      const idBox = document.createElement('div');
      idBox.setAttribute('contenteditable', 'true');
      idBox.setAttribute('role', 'textbox');
      idBox.setAttribute('aria-label', 'Apa yang Anda pikirkan, Bibin?');
      const idPreview = document.createElement('div');
      idPreview.setAttribute('role', 'article');
      idComposer.append(idHeading, idBox, idPreview);

      const idPostModal = document.createElement('div');
      idPostModal.setAttribute('role', 'dialog');
      const idPostHeading = document.createElement('h2');
      idPostHeading.textContent = 'Postingan Boby';
      const idPostArticle = document.createElement('div');
      idPostArticle.setAttribute('role', 'article');
      idPostArticle.textContent = 'Juara di hati rakyat';
      const idCommentBox = document.createElement('div');
      idCommentBox.setAttribute('contenteditable', 'true');
      idCommentBox.setAttribute('role', 'textbox');
      idCommentBox.setAttribute('aria-label', 'Tulis komentar...');
      idPostModal.append(idPostHeading, idPostArticle, idCommentBox);

      expect(isComposerDialog(idComposer)).toBe(true);
      expect(isQualifyingPostModal(idComposer)).toBe(false);
      expect(isComposerDialog(idPostModal)).toBe(false);
      expect(isQualifyingPostModal(idPostModal)).toBe(true);
    });

    it('excludes non-post dialogs lacking a top-level post article', () => {
      const dialog = document.createElement('div');
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-label', 'Notifications');
      dialog.textContent = 'Someone liked your photo';

      expect(isQualifyingPostModal(dialog)).toBe(false);
    });
  });

  describe('top-level post containers and element scope resolution', () => {
    it('excludes nested comment articles and standalone comment-labeled articles', () => {
      const post = document.createElement('div');
      post.setAttribute('role', 'article');
      const postBody = document.createElement('p');
      postBody.textContent = 'Main post content';

      const comment = document.createElement('div');
      comment.setAttribute('role', 'article');
      comment.setAttribute('aria-label', 'Comment by Alice');
      comment.textContent = 'Nested comment';
      post.append(postBody, comment);

      const orphanComment = document.createElement('div');
      orphanComment.setAttribute('role', 'article');
      orphanComment.setAttribute('aria-label', 'Reply by Bob');
      orphanComment.textContent = 'Orphan reply';

      document.body.append(post, orphanComment);

      expect(isCommentArticle(post)).toBe(false);
      expect(isCommentArticle(comment)).toBe(true);
      expect(isCommentArticle(orphanComment)).toBe(true);
      expect(isTopLevelPostContainer(post)).toBe(true);
      expect(isTopLevelPostContainer(comment)).toBe(false);
      expect(isTopLevelPostContainer(orphanComment)).toBe(false);

      expect(resolvePostContainer(comment)).toBe(post);
      expect(resolvePostContainer(postBody)).toBe(post);
      expect(resolvePostContainer(orphanComment)).toBeNull();
      expect(findPostContainers(document)).toEqual([post]);

      const detachedPost = document.createElement('div');
      detachedPost.setAttribute('role', 'article');
      expect(isCommentArticle(detachedPost)).toBe(false);
      expect(isTopLevelPostContainer(detachedPost)).toBe(true);

      const idComment = document.createElement('div');
      idComment.setAttribute('role', 'article');
      idComment.setAttribute('aria-label', 'Komentar oleh Ryan 20 jam yang lalu');
      const idReply = document.createElement('div');
      idReply.setAttribute('role', 'article');
      idReply.setAttribute('aria-label', 'Balasan oleh Bob');
      expect(isCommentArticle(idComment)).toBe(true);
      expect(isCommentArticle(idReply)).toBe(true);
    });

    it('resolves qualifying post modals as direct even over home or search URLs', () => {
      const feedPost = document.createElement('div');
      feedPost.setAttribute('role', 'article');

      const dialog = document.createElement('div');
      dialog.setAttribute('role', 'dialog');
      const modalPost = document.createElement('div');
      modalPost.setAttribute('role', 'article');
      dialog.append(modalPost);

      const nonPostDialog = document.createElement('div');
      nonPostDialog.setAttribute('role', 'dialog');
      const nonPostText = document.createElement('div');
      nonPostText.textContent = 'Settings';
      nonPostDialog.append(nonPostText);

      document.body.append(feedPost, dialog, nonPostDialog);

      expect(resolveElementScope(modalPost, 'https://www.facebook.com/search/posts/?q=x')).toBe(
        'direct',
      );
      expect(resolveElementScope(feedPost, 'https://www.facebook.com/search/posts/?q=x')).toBe(
        'search',
      );
      expect(resolveElementScope(feedPost, 'https://www.facebook.com/reel/999')).toBeNull();
      expect(resolveElementScope(nonPostDialog, 'https://www.facebook.com/')).toBeNull();
    });
  });

  describe('direct photo post container detection', () => {
    it('identifies only /photo and /photo.php direct routes via isDirectPhotoUrl', () => {
      expect(isDirectPhotoUrl('https://www.facebook.com/photo/?fbid=123&set=a.456')).toBe(true);
      expect(isDirectPhotoUrl('https://www.facebook.com/photo?fbid=123')).toBe(true);
      expect(isDirectPhotoUrl('https://web.facebook.com/photo.php?fbid=123')).toBe(true);
      expect(isDirectPhotoUrl('https://www.facebook.com/')).toBe(false);
      expect(isDirectPhotoUrl('https://www.facebook.com/groups/12345')).toBe(false);
      expect(isDirectPhotoUrl('https://www.facebook.com/groups/12345/posts/67890')).toBe(false);
      expect(isDirectPhotoUrl('https://www.facebook.com/search/photos/?q=cat')).toBe(false);
      expect(isDirectPhotoUrl('https://www.facebook.com/somepage/photos/')).toBe(false);
    });

    it('targets the dedicated wrapper div containing [role="main"] and [role="complementary"] on /photo routes', () => {
      const photoUrl = 'https://www.facebook.com/photo/?fbid=123&set=a.456';
      const wrapper = document.createElement('div');

      const stage = document.createElement('div');
      stage.setAttribute('role', 'main');
      const img = document.createElement('img');
      img.setAttribute('alt', 'Photo preview');
      stage.append(img);

      const sidebar = document.createElement('div');
      sidebar.setAttribute('role', 'complementary');
      const caption = document.createElement('p');
      caption.textContent = 'Photo caption with spoiler';
      const labeledComment = document.createElement('div');
      labeledComment.setAttribute('role', 'article');
      labeledComment.setAttribute('aria-label', 'Comment by Alice');
      labeledComment.textContent = 'Comment text';
      const unlabeledComment = document.createElement('div');
      unlabeledComment.setAttribute('role', 'article');
      unlabeledComment.textContent = 'Localized comment text';
      sidebar.append(caption, labeledComment, unlabeledComment);

      wrapper.append(stage, sidebar);
      document.body.append(wrapper);

      expect(findPostContainers(document, photoUrl)).toEqual([wrapper]);
      expect(resolvePostContainer(caption, photoUrl)).toBe(wrapper);
      expect(resolvePostContainer(sidebar, photoUrl)).toBe(wrapper);
      expect(resolvePostContainer(labeledComment, photoUrl)).toBe(wrapper);
      expect(resolvePostContainer(unlabeledComment, photoUrl)).toBe(wrapper);
      expect(resolveElementScope(wrapper, photoUrl)).toBe('direct');
    });

    it('falls back to [role="complementary"] when parent includes page chrome or navigation', () => {
      const photoUrl = 'https://www.facebook.com/photo.php?fbid=999';
      const page = document.createElement('div');

      const navbar = document.createElement('div');
      navbar.setAttribute('role', 'banner');
      navbar.textContent = 'Facebook';

      const stage = document.createElement('div');
      stage.setAttribute('role', 'main');

      const sidebar = document.createElement('div');
      sidebar.setAttribute('role', 'complementary');
      const caption = document.createElement('div');
      caption.textContent = 'Photo caption';
      sidebar.append(caption);

      page.append(navbar, stage, sidebar);
      document.body.append(page);

      expect(findPostContainers(document, photoUrl)).toEqual([sidebar]);
      expect(resolvePostContainer(caption, photoUrl)).toBe(sidebar);
      expect(resolveElementScope(sidebar, photoUrl)).toBe('direct');
    });

    it('does not activate photo container fallback when a top-level post [role="article"] exists', () => {
      const photoUrl = 'https://www.facebook.com/photo/?fbid=123';
      const wrapper = document.createElement('div');
      const stage = document.createElement('div');
      stage.setAttribute('role', 'main');
      const postArticle = document.createElement('div');
      postArticle.setAttribute('role', 'article');
      postArticle.textContent = 'Top-level article post';
      stage.append(postArticle);

      const sidebar = document.createElement('div');
      sidebar.setAttribute('role', 'complementary');
      sidebar.textContent = 'Sidebar text';

      wrapper.append(stage, sidebar);
      document.body.append(wrapper);

      expect(findPostContainers(document, photoUrl)).toEqual([postArticle]);
      expect(resolvePostContainer(sidebar, photoUrl)).toBeNull();
    });

    it('never matches [role="complementary"] or [role="main"] on Home, Groups, or Search routes', () => {
      const wrapper = document.createElement('div');
      const main = document.createElement('div');
      main.setAttribute('role', 'main');
      const sidebar = document.createElement('div');
      sidebar.setAttribute('role', 'complementary');
      const sidebarText = document.createElement('span');
      sidebarText.textContent = 'Sponsored sidebar spoiler';
      sidebar.append(sidebarText);
      wrapper.append(main, sidebar);
      document.body.append(wrapper);

      const nonPhotoUrls = [
        'https://www.facebook.com/',
        'https://www.facebook.com/groups/12345',
        'https://www.facebook.com/search/photos/?q=spoiler',
        'https://www.facebook.com/groups/12345/posts/67890',
      ];
      for (const url of nonPhotoUrls) {
        expect(findPostContainers(document, url), url).toEqual([]);
        expect(resolvePostContainer(sidebarText, url), url).toBeNull();
        expect(resolvePostContainer(sidebar, url), url).toBeNull();
      }
    });
  });
});
