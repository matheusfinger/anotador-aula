import os
from flask import Flask

def create_app():
    # Mapeia os diretórios reais do frontend
    base_dir = os.path.abspath(os.path.dirname(os.path.dirname(__file__)))
    template_dir = os.path.join(base_dir, 'frontend', 'templates')
    static_dir = os.path.join(base_dir, 'frontend', 'static')

    app = Flask(__name__, template_folder=template_dir, static_folder=static_dir)

    # Regista as rotas da aplicação (já sem o supabase)
    from backend import routes
    routes.init_routes(app)

    return app

if __name__ == '__main__':
    app = create_app()
    app.run(debug=True)