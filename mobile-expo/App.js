// 막차시계 (Expo Go 시연용)
// 맥에서 켜 둔 서버(포트 8000)의 t2-flow 화면을 그대로 띄운다. 화면을 고쳐도 앱은 새로고침만 하면 됨
// 화면이 보내는 그룹 멤버들의 일어날 시각으로 폰 알림(미리 알림)을 예약하고, 채팅 사진을 사진 앱에 저장하고,
// 화면이 물어보면 폰 GPS로 지금 위치를 알려 준다
// 맥 주소는 Expo가 알려 주는 개발 서버 주소(같은 맥)에서 가져옴 → 와이파이가 바뀌어도 고칠 것 없음
import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import * as Notifications from 'expo-notifications';
import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as Location from 'expo-location';

// 앱을 보고 있을 때도 알림을 위쪽 배너로 보여 줌
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
  }),
});

// 화면(room-common.js의 scheduleWakeAlarms)이 보낸 '이 방 알림 예약' 받아서 폰 알림으로 예약
// 메시지: { type: 'alarms', room: '코드', items: [{ id, at(밀리초), title, body }] }
// 같은 방의 예전 예약은 지우고 새로 예약 (시각이 바뀌어도 알림이 겹치지 않게)
async function scheduleAlarms({ room, items }) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(scheduled
    .filter(n => n.identifier.startsWith(room + '-'))
    .map(n => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  if (!items || !items.length) return;

  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') ({ status } = await Notifications.requestPermissionsAsync());
  if (status !== 'granted') return;   // 알림을 허용하지 않았으면 예약 안 함

  for (const item of items) {
    if (item.at <= Date.now()) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: item.id,
      content: { title: item.title, body: item.body, sound: true },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(item.at) },
    });
  }
}

// 채팅 사진 저장: 화면이 보낸 사진(data:image/…;base64,…)을 파일로 만든 뒤 사진 앱에 저장
async function saveImage({ dataUrl }) {
  const m = /^data:image\/(\w+);base64,(.*)$/.exec(dataUrl || '');
  if (!m) return;
  const { status } = await MediaLibrary.requestPermissionsAsync(true);   // 저장만 하는 권한
  if (status !== 'granted') {
    Alert.alert('사진 저장', '사진 앱 접근을 허용해야 저장할 수 있어요. 설정 > Expo Go > 사진에서 바꿀 수 있어요');
    return;
  }
  const uri = FileSystem.cacheDirectory + 'makcha-' + Date.now() + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]);
  await FileSystem.writeAsStringAsync(uri, m[2], { encoding: FileSystem.EncodingType.Base64 });
  await MediaLibrary.saveToLibraryAsync(uri);
  Alert.alert('사진 저장', '사진 앱에 저장했어요');
}

// 지금 위치: 폰 GPS로 받아서 화면에 돌려줌 (화면의 window.__onNativeLocation 을 부름)
// 결과: { ok: true, lat, lng, accuracy } 또는 { ok: false, reason: 'denied' | 'error' }
async function sendLocation(webRef) {
  let result;
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') result = { ok: false, reason: 'denied' };
    else {
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      result = { ok: true, lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
    }
  } catch (e) {
    result = { ok: false, reason: 'error' };
  }
  webRef.current?.injectJavaScript(`window.__onNativeLocation && window.__onNativeLocation(${JSON.stringify(result)}); true;`);
}

function onPageMessage(event, webRef) {
  let msg;
  try { msg = JSON.parse(event.nativeEvent.data); } catch (e) { return; }
  if (msg && msg.type === 'getLocation') sendLocation(webRef);
  if (msg && msg.type === 'alarms') scheduleAlarms(msg).catch(() => {});
  if (msg && msg.type === 'saveImage') saveImage(msg).catch(() => Alert.alert('사진 저장', '저장하지 못했어요. 다시 해 주세요'));
  // 설정 > 앱 링크 공유: 폰의 공유 창 (카톡·메시지·에어드롭 등)
  if (msg && msg.type === 'share') {
    Share.share({ title: msg.title, message: msg.text + '\n' + msg.url, url: msg.url }).catch(() => {});
  }
}

const SERVER_PORT = 8000;
const START_PAGE = '/t2-flow/index.html';

// 예: hostUri = "172.17.81.28:8081" → "http://172.17.81.28:8000/t2-flow/index.html"
function serverUrl(page = START_PAGE) {
  const hostUri = Constants.expoConfig?.hostUri || '';
  const host = hostUri.split(':')[0] || 'localhost';
  return `http://${host}:${SERVER_PORT}${page}`;
}

// QR 주소 exp://맥주소:8081/--/t2-flow/페이지?… 로 열면 그 페이지부터 보여 줌 (시연용 바로가기)
function pageFromLink(link) {
  if (!link) return null;
  const i = link.indexOf('/--/');
  return i >= 0 ? '/' + link.slice(i + 4) : null;
}

export default function App() {
  const webRef = useRef(null);
  const [failed, setFailed] = useState(false);
  const [page, setPage] = useState(START_PAGE);
  const url = serverUrl(page);

  // 바로가기 주소로 열렸으면 그 페이지로
  useEffect(() => {
    Linking.getInitialURL().then(link => { const p = pageFromLink(link); if (p) setPage(p); });
    const sub = Linking.addEventListener('url', ({ url: link }) => { const p = pageFromLink(link); if (p) { setFailed(false); setPage(p); } });
    return () => sub.remove();
  }, []);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
        <StatusBar style="dark" />
        {failed ? (
          <View style={styles.error}>
            <Text style={styles.errorTitle}>서버 화면을 못 불러왔어요</Text>
            <Text style={styles.errorDesc}>맥에서 서버가 켜져 있는지, 폰과 맥이 같은 와이파이인지 확인해 주세요.</Text>
            <Text style={styles.errorUrl}>{url}</Text>
            <Pressable style={styles.retry} onPress={() => { setFailed(false); webRef.current?.reload(); }}>
              <Text style={styles.retryText}>다시 시도</Text>
            </Pressable>
          </View>
        ) : (
          <WebView
            ref={webRef}
            source={{ uri: url }}
            style={styles.page}
            onError={() => setFailed(true)}
            onHttpError={() => setFailed(true)}
            onMessage={event => onPageMessage(event, webRef)}
            pullToRefreshEnabled
            allowsBackForwardNavigationGestures
            geolocationEnabled
            javaScriptEnabled
            domStorageEnabled
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F5F5F5' },
  error: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  errorTitle: { fontSize: 18, fontWeight: '800', color: '#1F2A44' },
  errorDesc: { fontSize: 14, color: '#5B6478', textAlign: 'center' },
  errorUrl: { fontSize: 12, color: '#8A92A3' },
  retry: { marginTop: 12, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 6, backgroundColor: '#3D6CE0' },
  retryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
