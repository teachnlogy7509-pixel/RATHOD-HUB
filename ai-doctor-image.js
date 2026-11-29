/* RATHOD HUB • AI Doctor Image Studio
   Text-to-image generation with server-enforced 3/day quota. */
(function () {
  'use strict';
  if (window.__RH_AI_DOCTOR_IMAGE_V1__) return;
  window.__RH_AI_DOCTOR_IMAGE_V1__ = true;

  var busy = false;
  var LIMIT = 3;

  function el(id) { return document.getElementById(id); }
  function setStatus(text, isError) {
    var node = el('ai-image-status');
    if (!node) return;
    node.textContent = text;
    node.classList.toggle('text-rose-300', !!isError);
    node.classList.toggle('text-slate-500', !isError);
  }

  function updateQuota(data) {
    var node = el('ai-image-quota');
    if (!node) return;
    var used = Math.max(0, Math.min(LIMIT, Number(data && data.used) || 0));
    var remaining = Math.max(0, Math.min(LIMIT, Number(data && data.remaining) || 0));
    node.textContent = remaining + ' / 3 left today';
    node.classList.toggle('text-rose-300', remaining === 0);
    node.classList.toggle('border-rose-400/30', remaining === 0);
    node.title = used + ' of 3 images used today';
  }

  async function requestImageApi(body) {
    var sessionResult = await db.auth.getSession();
    if (sessionResult.error) throw sessionResult.error;
    var token = sessionResult.data && sessionResult.data.session && sessionResult.data.session.access_token;
    if (!token) throw new Error('Image बनाने के लिए पहले login करें।');

    var response = await fetch(SUPABASE_URL + '/functions/v1/ai-image-generate', {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });
    var data = await response.json().catch(function () { return {}; });
    if (!response.ok || data.success === false) {
      if (typeof data.used !== 'undefined') updateQuota(data);
      throw new Error(data.error || ('Image request failed (' + response.status + ').'));
    }
    return data;
  }

  async function loadAIAgentImageQuota() {
    if (!user || !user.id) return;
    try {
      var data = await requestImageApi({ action: 'status' });
      updateQuota(data);
    } catch (error) {
      setStatus((error && error.message) || 'आज की image limit load नहीं हो सकी।', true);
    }
  }

  async function generateAIAgentImage() {
    if (busy) return;
    if (!user || !user.id) return toast('Image बनाने के लिए पहले login करें।', false);
    var input = el('ai-input');
    var prompt = input ? input.value.trim() : '';
    if (!prompt) {
      toast('पहले ऊपर बताओ कैसी image बनानी है। 😊', false);
      input && input.focus();
      return;
    }
    if (prompt.length > 4000) return toast('Image prompt 4,000 characters से छोटा रखें।', false);

    var button = el('ai-image-generate-button');
    var ratio = el('ai-image-ratio') ? el('ai-image-ratio').value : '3:4';
    busy = true;
    if (button) {
      button.disabled = true;
      button.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Creating…';
      button.classList.add('opacity-60', 'cursor-wait');
    }
    setStatus('🎨 आपकी study image बन रही है… इसमें कुछ समय लग सकता है।', false);

    try {
      var data = await requestImageApi({
        action: 'generate',
        prompt: prompt,
        aspectRatio: ratio
      });
      updateQuota(data);

      var saved = false;
      if (typeof window.saveAIAgentImageExchange === 'function') {
        try {
          await window.saveAIAgentImageExchange(prompt, data.imagePath, data.imageUrl);
          saved = true;
        } catch (historyError) {
          console.warn('Generated image could not be saved to chat history:', historyError && historyError.message ? historyError.message : historyError);
        }
      }
      if (!saved) {
        if (Array.isArray(aiAgentHistory)) {
          aiAgentHistory.push({ role: 'user', text: prompt, mode: aiAgentMode || 'doubt' });
          aiAgentHistory.push({
            role: 'assistant',
            text: '🎨 आपकी study image तैयार है!',
            mode: aiAgentMode || 'doubt',
            imagePath: data.imagePath,
            imageUrl: data.imageUrl
          });
          if (typeof renderAIAgentHistory === 'function') {
            el('ai-output') && el('ai-output').classList.remove('hidden');
            renderAIAgentHistory(false);
          }
        }
        toast('Image बन गई! लेकिन chat history save नहीं हो सकी।', false);
      } else {
        toast('आपकी AI study image तैयार है! ❤️');
      }
      if (input) input.value = '';
      setStatus('✅ Image तैयार है। आज ' + data.used + '/3 images use हुईं • ' + data.remaining + ' बाकी हैं।', false);
    } catch (error) {
      console.error('RATHOD AI image generation failed:', error);
      setStatus((error && error.message) || 'Image नहीं बन पाई। दोबारा कोशिश करें।', true);
      toast((error && error.message) || 'Image generation failed.', false);
    } finally {
      busy = false;
      if (button) {
        button.disabled = false;
        button.innerHTML = '<i class="fa-solid fa-image"></i> Generate Image';
        button.classList.remove('opacity-60', 'cursor-wait');
      }
    }
  }

  var originalSwitchTab = window.switchTab;
  if (typeof originalSwitchTab === 'function' && !window.__RH_AI_IMAGE_TAB_WRAPPED__) {
    window.__RH_AI_IMAGE_TAB_WRAPPED__ = true;
    window.switchTab = function (tab) {
      var result = originalSwitchTab.apply(this, arguments);
      if (tab === 'ai') setTimeout(loadAIAgentImageQuota, 0);
      return result;
    };
  }

  window.loadAIAgentImageQuota = loadAIAgentImageQuota;
  window.generateAIAgentImage = generateAIAgentImage;
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadAIAgentImageQuota, { once: true });
  }
})();