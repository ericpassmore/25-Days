import base64, importlib.util, io, json, os, tempfile, unittest
from pathlib import Path

sandbox = tempfile.TemporaryDirectory()
os.environ['ADVENTURE_DATA_DIR'] = sandbox.name
module_path = Path(__file__).resolve().parents[1] / 'server.py'
spec = importlib.util.spec_from_file_location('adventure_server', module_path)
server = importlib.util.module_from_spec(spec); spec.loader.exec_module(server)

class MockHandler(server.Handler):
    def __init__(self, method, path, payload=None, cookie=None, origin=None):
        self.path = server.BASE + path
        self.headers = {'Host': 'example.test'}
        if origin: self.headers['Origin'] = origin
        if cookie: self.headers['Cookie'] = cookie
        self.client_address=('127.0.0.1',12345)
        raw=json.dumps(payload).encode() if payload is not None else b''
        self.headers['Content-Length']=str(len(raw))
        self.rfile=io.BytesIO(raw); self.result=None
        getattr(self,'do_'+method)()
    def respond(self, status, body, mime='application/json; charset=utf-8', cookie=None, cache='no-store'):
        self.result=(status,body,mime,cookie)

def req(method,path,payload=None,cookie=None,origin=None):
    return MockHandler(method,path,payload,cookie,origin).result

def cookie_of(result): return result[3].split(';',1)[0]

class ServerTest(unittest.TestCase):
    def test_csp_allows_image_upload_blob_urls_only_as_images(self):
        headers = {}
        handler = object.__new__(server.Handler)
        handler.send_header = lambda key, value: headers.update({key: value})
        handler.headers_common()
        policy = headers['Content-Security-Policy']
        directives = {parts[0]: parts[1:] for part in policy.split(';')
                      if (parts := part.split())}
        self.assertIn('blob:', directives['img-src'])
        self.assertNotIn('blob:', directives['script-src'])

    def test_complete_account_workflow_and_isolation(self):
        registered=req('POST','/api/register',{'pin':'0042'})
        self.assertEqual(registered[0],200); first=cookie_of(registered)
        self.assertIn('HttpOnly',registered[3]); self.assertIn('SameSite=Strict',registered[3])
        self.assertEqual(req('POST','/api/register',{'pin':'0042'})[0],409)
        self.assertEqual(req('POST','/api/login',{'pin':'0042'})[0],200)
        self.assertEqual(req('POST','/api/login',{'pin':'abcd'})[0],400)
        self.assertEqual(req('GET','/api/progress')[0],401)
        saved={'name':'Rory','race':'Lizard','done_1':True,'stat_Strength':'12'}
        self.assertEqual(req('POST','/api/progress',{'values':saved},first)[0],200)
        self.assertEqual(req('GET','/api/progress',cookie=first)[1]['values'],saved)
        self.assertEqual(req('POST','/api/progress',{'values':saved},first,'https://evil.test')[0],403)
        photo=b'\xff\xd8\xff' + b'test photo bytes'
        encoded='data:image/jpeg;base64,'+base64.b64encode(photo).decode()
        self.assertEqual(req('POST','/api/photo/final22',{'data':encoded},first)[0],200)
        self.assertEqual(req('GET','/api/photo/final22',cookie=first)[1],photo)
        self.assertEqual(req('GET','/api/progress',cookie=first)[1]['photos'],['final22'])
        self.assertEqual(req('POST','/api/photo/other',{'data':encoded},first)[0],404)
        second=cookie_of(req('POST','/api/register',{'pin':'9876'}))
        self.assertEqual(req('GET','/api/progress',cookie=second)[1]['values'],{})
        self.assertEqual(req('GET','/api/photo/final22',cookie=second)[0],404)
        self.assertEqual(req('POST','/api/logout',{},first)[0],200)
        self.assertEqual(req('GET','/api/progress',cookie=first)[0],401)
    def test_static_restrictions_and_payload_validation(self):
        self.assertEqual(req('GET','/index.html')[0],200)
        self.assertEqual(req('GET','/server.py')[0],404)
        self.assertEqual(req('GET','/../server.py')[0],404)
        c=cookie_of(req('POST','/api/register',{'pin':'4444'}))
        self.assertEqual(req('POST','/api/progress',{'values':{'bad field':'x'}},c)[0],400)
        self.assertEqual(req('POST','/api/photo/final22',{'data':'data:image/jpeg;base64,YQ=='},c)[0],400)

if __name__ == '__main__': unittest.main()
